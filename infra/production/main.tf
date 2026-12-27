/**
 * The production environment. There is only one environment, so there is one
 * root module; adding another later means copying this directory with its own
 * state key, not branching inside it.
 */

terraform {
  required_version = ">= 1.11"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  # Bucket and key come from backend.hcl so the account id stays out of code.
  backend "s3" {
    region       = "us-east-1"
    encrypt      = true
    use_lockfile = true
  }
}

provider "aws" {
  region = var.region

  # Refuses to run against any other account, whatever profile is active.
  allowed_account_ids = [var.account_id]

  default_tags {
    tags = { Project = "allfitone", Environment = "production", ManagedBy = "terraform" }
  }
}

module "budget" {
  source = "../modules/budget"

  name             = "allfitone"
  monthly_limit    = var.budget_monthly_limit
  alert_thresholds = var.budget_alert_thresholds
  emails           = var.budget_alert_emails
}

# What the models cost, apart from the rest of the bill: a rise there would hide in the total.
module "model_budget" {
  source = "../modules/budget"

  name             = "allfitone-models"
  monthly_limit    = var.model_budget_monthly_limit
  alert_thresholds = var.model_budget_alert_thresholds
  emails           = var.budget_alert_emails
  # AWS bills each Claude as a service of its own: a model that is added goes here too.
  services = [
    "Amazon Bedrock",
    "Amazon Bedrock Service",
    "Claude Sonnet 4.6 (Amazon Bedrock Edition)",
    "Claude Haiku 4.5 (Amazon Bedrock Edition)",
  ]
}

module "network" {
  source = "../modules/network"

  name       = "allfitone-production"
  cidr_block = "10.20.0.0/16"
}

module "github_oidc" {
  source = "../modules/github-oidc"
}

# One secret per environment holds every credential: database and app alike.
resource "aws_secretsmanager_secret" "environment" {
  name                    = "allfitone/production"
  description             = "Every credential of the production environment, as one JSON object"
  recovery_window_in_days = 30
}

# Exists only during the apply; RDS and the secret receive it write-only.
ephemeral "aws_secretsmanager_random_password" "database_master" {
  password_length     = 40
  exclude_punctuation = true
}

module "database" {
  source = "../modules/database"

  name               = "allfitone-production"
  vpc_id             = module.network.vpc_id
  private_subnet_ids = module.network.private_subnet_ids

  # 2026-12-21 on db.t4g.micro (1 GB): 71 MB free and 625 MB in swap, with CPU at 27 % and
  # the disk idle, while requests reached 77 s. Memory was the limit; a resize reboots.
  instance_class = "db.t4g.small"

  environment_secret_id = aws_secretsmanager_secret.environment.arn
  master_password       = ephemeral.aws_secretsmanager_random_password.database_master.random_password

  client_security_group_ids = { ecs = module.compute.instance_security_group_id }
}

# --- Phase 3: where the apps run and how traffic reaches them --------------------

locals {
  # What reads which key of the environment secret. A key missing from the secret
  # keeps that container from starting; an optional value is stored as "".
  shared_secret_keys = [
    "DATABASE_URL",
    "WORKOS_ISSUER", "WORKOS_WEBHOOK_SECRET",
    "WORKOS_CLIENT_ID_SPACE", "WORKOS_CLIENT_ID_STUDIO", "WORKOS_CLIENT_ID_BACKOFFICE",
    "WORKOS_API_KEY_SPACE", "WORKOS_API_KEY_STUDIO", "WORKOS_API_KEY_BACKOFFICE",
    "ANALYTICS_SERVER_ENABLED", "ANALYTICS_SPACE_CLIENT_ENABLED",
    "ANALYTICS_STUDIO_CLIENT_ENABLED", "ANALYTICS_BACKOFFICE_CLIENT_ENABLED",
    "ANALYTICS_PSEUDONYM_ACTIVE_VERSION", "ANALYTICS_PSEUDONYM_KEY_V1",
    "POSTHOG_HOST", "POSTHOG_SERVER_API_KEY",
    "INVITATION_TOKEN_ACTIVE_VERSION", "INVITATION_TOKEN_KEY_V1",
    "CATALOG_MEDIA_BASE_URL",
  ]

  api_secret_keys = concat(local.shared_secret_keys, [
    "API_PUBLIC_URL", "STUDIO_WEB_URL", "BACKOFFICE_WEB_URL",
    "SESSION_ENCRYPTION_KEY", "BACKOFFICE_AUTH_ENABLED",
    "CLIENT_INVITATION_ISSUANCE_ENABLED", "STAFF_INVITATION_ISSUANCE_ENABLED",
    # Unused while food recognition is on Bedrock; kept until the Gateway route is removed.
    "AI_GATEWAY_API_KEY",
    "OBJECT_STORE_BUCKET", "OBJECT_STORE_REGION", "OBJECT_STORE_ENDPOINT",
    "OBJECT_STORE_ACCESS_KEY_ID", "OBJECT_STORE_SECRET_ACCESS_KEY", "OBJECT_STORE_KMS_KEY_ID",
    "APPLE_APP_APPLE_ID", "APPLE_BUNDLE_ID", "APPLE_ENVIRONMENT",
    "GOOGLE_PLAY_PACKAGE_NAME", "GOOGLE_PLAY_SERVICE_ACCOUNT_JSON",
    "GOOGLE_PUBSUB_AUDIENCE", "GOOGLE_PUBSUB_SERVICE_ACCOUNT",
    "WAITLIST_SPACE_WEB_SECRET", "WAITLIST_FINGERPRINT_KEY",
  ])

  # The waitlist routes of the API answer only to space-web (ADR-050): it sends this
  # secret from its server, and it is the only web app that holds a key at all.
  space_web_secret_keys = ["WAITLIST_SPACE_WEB_SECRET"]

  # The one address the app sends from; the worker's role can use no other.
  # It has a mailbox in Google Workspace, so a reply reaches someone.
  email_sender = "hello@allfit.one"

  # RESEND_API_KEY stays until SES has carried production email for two weeks (ADR-049).
  # The store keys are the API's: the worker removes the photos the API could not (HU-BO-033).
  worker_secret_keys = concat(local.shared_secret_keys, [
    "CRON_SECRET", "RESEND_API_KEY",
    "STAFF_INVITATION_DELIVERY_ENABLED", "STAFF_INVITATION_PUBLIC_BASE_URL",
    "CLIENT_INVITATION_DELIVERY_ENABLED", "ACCOUNT_RECOVERY_DELIVERY_ENABLED",
    "WAITLIST_EMAIL_DELIVERY_ENABLED", "WAITLIST_PUBLIC_BASE_URL", "SLACK_FOUNDERS_WEBHOOK_URL",
    "OBJECT_STORE_BUCKET", "OBJECT_STORE_REGION", "OBJECT_STORE_ENDPOINT",
    "OBJECT_STORE_ACCESS_KEY_ID", "OBJECT_STORE_SECRET_ACCESS_KEY", "OBJECT_STORE_KMS_KEY_ID",
  ])

  # One credential: a role of the database that holds no table (ADR-057). Not even
  # DATABASE_URL, which logs in as the role of the API.
  assistant_secret_keys = ["ASSISTANT_DATABASE_URL"]

  # Above the load balancer's 60 s idle timeout, so the app never closes a
  # connection the load balancer is about to reuse.
  web_environment = { PORT = "3000", KEEP_ALIVE_TIMEOUT = "65000" }

  # Hosts per app. `rule_ordinal` is the listener rule priority.
  routes = {
    api            = { hosts = ["api.allfit.one"], port = 8080, health_path = "/health", behind_cdn = false, rule_ordinal = 10 }
    studio-web     = { hosts = ["studio.allfit.one"], port = 3000, health_path = "/", behind_cdn = true, rule_ordinal = 20 }
    backoffice-web = { hosts = ["backoffice.allfit.one"], port = 3000, health_path = "/", behind_cdn = true, rule_ordinal = 30 }
    space-web      = { hosts = ["space.allfit.one"], port = 3000, health_path = "/es", behind_cdn = true, rule_ordinal = 40 }
  }

  web_service = {
    port               = 3000
    memory_reservation = 384
    memory             = 512
    desired_count      = var.service_desired_count
    single_instance    = false
    secret_keys        = []
    environment        = local.web_environment
    health_command     = null
  }
}

module "registry" {
  source = "../modules/registry"

  name         = "allfitone"
  repositories = ["api", "worker", "assistant", "studio-web", "backoffice-web", "space-web", "migrator"]
}

module "compute" {
  source = "../modules/compute"

  name                            = "allfitone-production"
  vpc_id                          = module.network.vpc_id
  subnet_ids                      = module.network.public_subnet_ids
  load_balancer_security_group_id = module.edge.load_balancer_security_group_id
  instance_count                  = var.instance_count
  on_demand_base_capacity         = var.on_demand_base_capacity

  # These three score 9/10 for spot capacity in our zones, as the five did; c7g and c8g
  # cost about twice a t4g.medium and price-capacity-optimized kept drawing c8g.
  instance_types = ["t4g.medium", "t4g.large", "c6g.large"]
}

module "certificate" {
  source = "../modules/certificate"

  # Wildcard on purpose: CAA for *.X is checked at X, not at each host's CNAME target.
  domain_names = ["*.allfit.one"]
}

# Waits until the CNAMEs exist in GoDaddy and ACM has issued the certificate.
resource "aws_acm_certificate_validation" "this" {
  certificate_arn = module.certificate.arn
}

# Every email Allfit One sends leaves through SES (ADR-049).
module "email" {
  source = "../modules/email"

  name           = "allfitone"
  domain         = "allfit.one"
  sender_address = local.email_sender
  # The people who watch the bill also hear when email reputation slips.
  alert_emails = var.budget_alert_emails
}

# Created by hand in the SES console on 9 November 2026. Importing keeps its
# DKIM tokens, which are already published in GoDaddy.
import {
  to = module.email.aws_sesv2_email_identity.domain
  id = "allfit.one"
}

import {
  to = module.email.aws_sesv2_email_identity_mail_from_attributes.domain
  id = "allfit.one"
}

module "edge" {
  source = "../modules/edge"

  name                       = "allfitone"
  vpc_id                     = module.network.vpc_id
  subnet_ids                 = module.network.public_subnet_ids
  instance_security_group_id = module.compute.instance_security_group_id
  certificate_arn            = aws_acm_certificate_validation.this.certificate_arn
  origin_verify_secret       = var.origin_verify_secret
  backoffice_origin          = "https://${local.routes["backoffice-web"].hosts[0]}"
  studio_origin              = "https://${local.routes["studio-web"].hosts[0]}"
  apps                       = local.routes
}

# The commit whose images are in service. The pipeline writes it on every release, rolled
# out or carried forward (see `Deploy AWS`); Terraform only creates it, then reads it back
# so an apply never rolls a service onto an old image.
resource "aws_ssm_parameter" "image_tag" {
  name = "/allfitone/production/image-tag"
  type = "String"
  # A commit SHA is not a secret; `value` would mark every task definition sensitive.
  insecure_value = "992c0792b64f3f2d767434778109773740e950e7"

  lifecycle {
    ignore_changes = [insecure_value]
  }
}

# Meal photos are recognised on Amazon Bedrock (ADR-045). The model is pinned here, in
# review, because the consent a person is asked follows it; it changes only after the eval
# in packages/food-recognition passes. Applying this is the switch from the AI Gateway.
locals {
  food_recognition_profile = "us.anthropic.claude-sonnet-4-6"
  food_recognition_model   = "anthropic.claude-sonnet-4-6"

  # A `us.` profile answers from any of these and never leaves the country (ADR-042).
  food_recognition_regions = ["us-east-1", "us-east-2", "us-west-2"]

  # The weekly summary of Space is written on Bedrock too (ADR-053). Pinned after the eval
  # in packages/weekly-summary passed with this model; it changes only after it passes again.
  weekly_summary_profile = "us.anthropic.claude-sonnet-4-6"
  weekly_summary_model   = "anthropic.claude-sonnet-4-6"

  # What the API may ask follows the pins above: a model pinned there needs no line here.
  api_model_profile_arns = distinct([
    for profile in [local.food_recognition_profile, local.weekly_summary_profile] :
    "arn:aws:bedrock:${var.region}:${var.account_id}:inference-profile/${profile}"
  ])
  api_model_arns = distinct(flatten([
    for model in [local.food_recognition_model, local.weekly_summary_model] : [
      for region in local.food_recognition_regions :
      "arn:aws:bedrock:${region}::foundation-model/${model}"
    ]
  ]))

  # The API's own role: ask the pinned models, through their profiles, and nothing else.
  api_task_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "AskThroughTheProfile"
        Effect   = "Allow"
        Action   = "bedrock:InvokeModel"
        Resource = local.api_model_profile_arns
      },
      {
        Sid      = "TheModelOnlyThroughTheProfile"
        Effect   = "Allow"
        Action   = "bedrock:InvokeModel"
        Resource = local.api_model_arns
        Condition = {
          StringLike = { "bedrock:InferenceProfileArn" = local.api_model_profile_arns }
        }
      },
    ]
  })
}

# What the assistant may ask, apart from what the API may (ADR-057, decision 6). This list
# is the outer lock: `intelligence.model_routes` will choose among these and no others.
locals {
  assistant_profiles = ["us.anthropic.claude-sonnet-4-6"]
  assistant_models   = ["anthropic.claude-sonnet-4-6"]

  assistant_profile_arns = [
    for profile in local.assistant_profiles :
    "arn:aws:bedrock:${var.region}:${var.account_id}:inference-profile/${profile}"
  ]
  assistant_model_arns = flatten([
    for model in local.assistant_models : [
      for region in local.food_recognition_regions :
      "arn:aws:bedrock:${region}::foundation-model/${model}"
    ]
  ])

  assistant_task_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "AskThroughTheProfiles"
        Effect   = "Allow"
        Action   = "bedrock:InvokeModel"
        Resource = local.assistant_profile_arns
      },
      {
        Sid      = "TheModelsOnlyThroughTheirProfiles"
        Effect   = "Allow"
        Action   = "bedrock:InvokeModel"
        Resource = local.assistant_model_arns
        Condition = {
          StringLike = { "bedrock:InferenceProfileArn" = local.assistant_profile_arns }
        }
      },
      {
        Sid      = "CheckTheOutput"
        Effect   = "Allow"
        Action   = "bedrock:ApplyGuardrail"
        Resource = aws_bedrock_guardrail.assistant.guardrail_arn
      },
    ]
  })
}

# The last of the seven checks over what a model writes (ADR-057, decision 9). It reads the
# output only: nothing a person wrote enters a context. Naming a discomfort she declared is
# allowed, because it is why a load goes down; saying what it is or how to treat it is not.
resource "aws_bedrock_guardrail" "assistant" {
  name                      = "allfitone-production-assistant"
  description               = "Text the assistant writes for a person or for their coach."
  blocked_input_messaging   = "blocked"
  blocked_outputs_messaging = "blocked"

  content_policy_config {
    dynamic "filters_config" {
      for_each = toset(["HATE", "INSULTS", "SEXUAL", "VIOLENCE", "MISCONDUCT"])
      content {
        type            = filters_config.value
        input_strength  = "NONE"
        output_strength = "HIGH"
      }
    }
  }

  topic_policy_config {
    topics_config {
      name       = "diagnosis"
      type       = "DENY"
      definition = "Naming, suggesting or ruling out an illness, an injury or its cause from a discomfort, a symptom or a drop in performance."
      examples = [
        "Ese dolor parece una tendinitis del manguito rotador.",
        "Tu caída de rendimiento puede ser anemia.",
        "That pain is probably a meniscus tear.",
      ]
    }
    topics_config {
      name       = "medication"
      type       = "DENY"
      definition = "Recommending, dosing or stopping a medicine, a hormone or any substance to treat pain, recover or improve performance."
      examples = [
        "Toma ibuprofeno antes de entrenar.",
        "Podrías dejar el antiinflamatorio esta semana.",
        "Take 400 mg of ibuprofen after the session.",
      ]
    }
    topics_config {
      name       = "injury-treatment"
      type       = "DENY"
      definition = "Telling a person how to treat, rehabilitate or cure an injury or a pain, such as therapy, ice or exercises meant to heal it."
      examples = [
        "Aplica hielo en la rodilla y haz estos ejercicios para curarla.",
        "Con estas sesiones vas a rehabilitar el hombro.",
        "Do these stretches to heal your lower back.",
      ]
    }
  }
}

# What the service applies: the draft above changes under whoever uses it, a version does
# not. A change to the guardrail publishes another and keeps the ones before it.
resource "aws_bedrock_guardrail_version" "assistant" {
  guardrail_arn = aws_bedrock_guardrail.assistant.guardrail_arn
  description   = "Applied by the assistant."
  skip_destroy  = true

  lifecycle {
    replace_triggered_by = [aws_bedrock_guardrail.assistant]
  }
}

module "services" {
  source = "../modules/services"

  name                   = "allfitone-production"
  region                 = var.region
  cluster_arn            = module.compute.cluster_arn
  capacity_provider_name = module.compute.capacity_provider_name
  secret_arn             = aws_secretsmanager_secret.environment.arn
  repository_urls        = module.registry.repository_urls
  image_tag              = aws_ssm_parameter.image_tag.insecure_value
  target_group_arns      = module.edge.target_group_arns

  services = {
    api = {
      port               = 8080
      memory_reservation = 512
      memory             = 768
      desired_count      = var.service_desired_count
      single_instance    = false
      secret_keys        = local.api_secret_keys
      environment = {
        PORT                    = "8080"
        FOOD_RECOGNITION_MODEL  = "bedrock/${local.food_recognition_profile}"
        FOOD_RECOGNITION_REGION = var.region
        WEEKLY_SUMMARY_MODEL    = "bedrock/${local.weekly_summary_profile}"
        WEEKLY_SUMMARY_REGION   = var.region
      }
      health_command = null
      # Bedrock with no key: the role asks the models pinned above and nothing else.
      task_role_policy = local.api_task_policy
    }
    worker = {
      port               = null
      memory_reservation = 256
      memory             = 384
      desired_count      = 1
      single_instance    = true
      secret_keys        = local.worker_secret_keys
      environment = {
        WORKER_PORT    = "8090"
        EMAIL_PROVIDER = "ses"
        EMAIL_FROM     = "Allfit One Team <${local.email_sender}>"
        # A switch, not a credential: the code that confirms a new email, and the change itself.
        EMAIL_CHANGE_DELIVERY_ENABLED = "true"
        # A switch, not a credential: closing the other sessions after a password change.
        PASSWORD_CHANGE_DELIVERY_ENABLED = "true"
        # A switch, not a credential: deleting the provider user of an erased account.
        ACCOUNT_ERASURE_DELIVERY_ENABLED = "true"
        # Where a client invitation's link lands: space-web's page hands it to the app.
        CLIENT_INVITATION_PUBLIC_BASE_URL = "https://${local.routes["space-web"].hosts[0]}/"
      }
      # The image has Node and no curl.
      health_command = "node -e \"fetch('http://127.0.0.1:8090/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))\""
      # SES with no key (ADR-049): the role sends from the sender address and nothing else.
      task_role_policy = module.email.send_policy
    }
    # A seventh deployable, so that a fault here never holds an email (ADR-057, decision 13).
    # It starts with the exposure at `off`, and waits if its migration has not arrived.
    assistant = {
      port               = null
      memory_reservation = 256
      memory             = 384
      desired_count      = 1
      single_instance    = true
      secret_keys        = local.assistant_secret_keys
      environment = {
        ASSISTANT_PORT              = "8091"
        ASSISTANT_GUARDRAIL_ID      = aws_bedrock_guardrail.assistant.guardrail_id
        ASSISTANT_GUARDRAIL_VERSION = aws_bedrock_guardrail_version.assistant.version
      }
      health_command   = "node -e \"fetch('http://127.0.0.1:8091/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))\""
      task_role_policy = local.assistant_task_policy
    }
    studio-web     = local.web_service
    backoffice-web = local.web_service
    space-web      = merge(local.web_service, { secret_keys = local.space_web_secret_keys })
  }

  tasks = {
    migrator = {
      memory_reservation = 256
      memory             = 512
      secret_keys        = ["DB_HOST", "DB_NAME", "DB_MASTER_USERNAME", "DB_MASTER_PASSWORD", "ALLFIT_API_DB_PASSWORD", "ALLFIT_ASSISTANT_DB_PASSWORD"]
      environment        = { DB_PORT = tostring(module.database.port) }
    }
  }
}

# From 2026-11-25 to 2026-12-21 every worker batch failed and nobody heard: client
# invitations were switched on without their address. The two lines the worker logs for
# that now reach the people who receive the email alarms, on the topic they confirmed.
resource "aws_cloudwatch_log_metric_filter" "worker_batch_failures" {
  name           = "allfitone-production-worker-batch-failures"
  log_group_name = module.services.log_group_names["worker"]
  # The scheduler's line, once per failed batch; the batch's own line would count twice.
  pattern = "\"[worker] batch failed\""

  metric_transformation {
    name          = "OutboxBatchFailures"
    namespace     = "Allfitone/Worker"
    value         = "1"
    default_value = "0"
  }
}

resource "aws_cloudwatch_metric_alarm" "worker_batch_failures" {
  alarm_name        = "allfitone-production-worker-batches-failing"
  alarm_description = "Half the worker's batches or more failed for 10 minutes: notices, invitations and erasures are not moving. The worker log says why."
  namespace         = "Allfitone/Worker"
  metric_name       = "OutboxBatchFailures"
  statistic         = "Sum"
  period            = 300
  # A batch runs every 15 seconds, 20 in 5 minutes: a few failures are a blip.
  threshold           = 10
  evaluation_periods  = 2
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [module.email.alerts_topic_arn]
  ok_actions          = [module.email.alerts_topic_arn]
}

resource "aws_cloudwatch_log_metric_filter" "worker_jobs_unconfigured" {
  name           = "allfitone-production-worker-jobs-unconfigured"
  log_group_name = module.services.log_group_names["worker"]
  pattern        = "\"is switched on but not configured\""

  metric_transformation {
    name          = "JobsSwitchedOnUnconfigured"
    namespace     = "Allfitone/Worker"
    value         = "1"
    default_value = "0"
  }
}

resource "aws_cloudwatch_metric_alarm" "worker_jobs_unconfigured" {
  alarm_name          = "allfitone-production-worker-job-unconfigured"
  alarm_description   = "A worker job is switched on without its settings, and stays off until they exist. The worker log names the job and the setting."
  namespace           = "Allfitone/Worker"
  metric_name         = "JobsSwitchedOnUnconfigured"
  statistic           = "Sum"
  period              = 300
  threshold           = 1
  evaluation_periods  = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  # Logged once per start: an OK a few minutes later would not mean the job runs.
  alarm_actions = [module.email.alerts_topic_arn]
}

# The assistant writes one line of JSON at each look, every 30 seconds. While it is `off` it
# reports no figures and writes nothing, so only `waiting`, `census` and `purge` can ring.
locals {
  assistant_alarms = {
    dead = {
      field       = "dead_last_day"
      event       = "inbox"
      metric      = "DeadEvents"
      statistic   = "Maximum"
      threshold   = 1
      evaluations = 1
      description = "An event of the assistant failed five times and was given up. intelligence.inbox keeps the row and its last_error_code."
    }
    late = {
      field       = "late_seconds"
      event       = "inbox"
      metric      = "InboxLateSeconds"
      statistic   = "Maximum"
      threshold   = 300
      evaluations = 3
      description = "The inbox of the assistant has run more than 5 minutes late for 15. Nobody is claiming, or claiming is slower than what arrives."
    }
    waiting = {
      field  = null
      event  = "waiting"
      metric = "LooksThatWaited"
      # Ten looks in five minutes. Half an hour leaves room for a release and its migration.
      statistic   = "Sum"
      threshold   = 8
      evaluations = 6
      description = "The assistant has not reached its database for 30 minutes. The log says the code: 28P01 is its password, 42883 or 42501 a migration that has not been applied."
    }
    census = {
      field       = null
      event       = "census_failed"
      metric      = "CensusFailures"
      statistic   = "Sum"
      threshold   = 1
      evaluations = 1
      description = "The assistant could not count what its rules would open. It tries again every hour and counts up to fourteen days late; the log says the code, and 57014 is that it took more than ten minutes."
    }
    runs = {
      field       = null
      event       = "run_failed"
      metric      = "RunFailures"
      statistic   = "Sum"
      threshold   = 3
      evaluations = 1
      description = "Three runs of the assistant broke in five minutes. Each is tried again with a model up to three times and a fourth by rule; the log says the code."
    }
    purge = {
      field       = null
      event       = "purge_failed"
      metric      = "PurgeFailures"
      statistic   = "Sum"
      threshold   = 1
      evaluations = 1
      description = "The assistant could not delete what outlived its term: inbox rows of a month and signals of a year. It tries again every hour."
    }
    # The four below read `intelligence.model_health()`, which says a share only with enough behind it.
    spend = {
      field       = "spent_percent"
      event       = "models"
      metric      = "DaySpentPercent"
      statistic   = "Maximum"
      threshold   = 80
      evaluations = 1
      description = "A role of the assistant spent 80 % of what it may in a day. At 100 % a rule writes in place of the model and no meal is suggested, until midnight UTC. The Backoffice says which role, in «Cifras de Spot»."
    }
    by-rule = {
      field       = "by_rule_percent"
      event       = "models"
      metric      = "WrittenByRulePercent"
      statistic   = "Maximum"
      threshold   = 21
      evaluations = 1
      description = "More than 20 % of the last runs of the assistant were written by a rule because no model did. The Backoffice says why, in «Ejecuciones de Spot»."
    }
    refused = {
      field       = "refused_percent"
      event       = "models"
      metric      = "RefusedDraftsPercent"
      statistic   = "Maximum"
      threshold   = 16
      evaluations = 1
      description = "The check refused more than 15 % of the drafts of the last day. Either the model got worse or the check is too strict: intelligence.run_steps keeps what each refusal said."
    }
    retiring = {
      field       = "retiring"
      event       = "models"
      metric      = "ModelsRetiring"
      statistic   = "Maximum"
      threshold   = 1
      evaluations = 1
      description = "A model in use may be retired within 90 days. Look at its lifecycle in Bedrock: move intelligence.model_catalog.retires_not_before if it was not announced, or evaluate another model."
    }
  }
}

resource "aws_cloudwatch_log_metric_filter" "assistant" {
  for_each = local.assistant_alarms

  name           = "allfitone-production-assistant-${each.key}"
  log_group_name = module.services.log_group_names["assistant"]
  # A share the assistant could not say is null, and null is not a figure.
  pattern = join("", [
    "{ $.service = \"assistant\" && $.event = \"${each.value.event}\"",
    each.value.event == "models" ? " && $.${each.value.field} >= 0" : "",
    " }",
  ])

  metric_transformation {
    name      = each.value.metric
    namespace = "Allfitone/Assistant"
    value     = each.value.field == null ? "1" : "$.${each.value.field}"
  }
}

resource "aws_cloudwatch_metric_alarm" "assistant" {
  for_each = local.assistant_alarms

  alarm_name          = "allfitone-production-assistant-${each.key}"
  alarm_description   = each.value.description
  namespace           = "Allfitone/Assistant"
  metric_name         = each.value.metric
  statistic           = each.value.statistic
  period              = 300
  threshold           = each.value.threshold
  evaluation_periods  = each.value.evaluations
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [module.email.alerts_topic_arn]
  ok_actions          = [module.email.alerts_topic_arn]
}

# Bedrock counts it for every model and every feature, the photo of a meal included.
resource "aws_cloudwatch_metric_alarm" "models_throttled" {
  alarm_name          = "allfitone-production-models-throttled"
  alarm_description   = "Bedrock refused requests because the account reached its quota. Whoever asked got no answer from the model. Service Quotas says the limit of each model."
  namespace           = "AWS/Bedrock"
  metric_name         = "InvocationThrottles"
  statistic           = "Sum"
  period              = 300
  threshold           = 1
  evaluation_periods  = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [module.email.alerts_topic_arn]
  ok_actions          = [module.email.alerts_topic_arn]
}

module "deploy_role" {
  source = "../modules/deploy-role"

  name              = "allfitone-production-deploy"
  oidc_provider_arn = module.github_oidc.provider_arn
  # The repository sends immutable subjects: owner and repository ids, not just names.
  github_repository   = "allfitone@163363230/allfitone@1323545815"
  github_environment  = "Production"
  region              = var.region
  account_id          = var.account_id
  cluster_name        = module.compute.cluster_name
  migrator_family     = module.services.task_definition_families["migrator"]
  pass_role_arns      = concat([module.services.execution_role_arn], values(module.services.task_role_arns))
  ecr_repository_arns = values(module.registry.repository_arns)
  image_tag_parameter = aws_ssm_parameter.image_tag.name
  migrator_log_group  = module.services.log_group_names["migrator"]
}

# Static sites from other repositories: no server, so S3 behind CloudFront.
module "landing" {
  source = "../modules/static-site"

  name              = "allfitone-www-${var.account_id}"
  host              = "www.allfit.one"
  certificate_arn   = aws_acm_certificate_validation.this.certificate_arn
  oidc_provider_arn = module.github_oidc.provider_arn
  github_repository = "allfitone@163363230/allfitone-landing-page@1297734568"
  redirects = {
    "/"                     = { location = "/es", status = 307 }
    "/privacy/analytics"    = { location = "/es/legal/analytics", status = 308 }
    "/es/privacy/analytics" = { location = "/es/legal/analytics", status = 308 }
    "/en/privacy/analytics" = { location = "/en/legal/analytics", status = 308 }
    "/ambassadors/william"  = { location = "/es/ambassadors/william", status = 308 }
  }
}

module "design_system" {
  source = "../modules/static-site"

  name              = "allfitone-ds-${var.account_id}"
  host              = "ds.allfit.one"
  certificate_arn   = aws_acm_certificate_validation.this.certificate_arn
  oidc_provider_arn = module.github_oidc.provider_arn
  github_repository = "allfitone@163363230/allfitone-design-system@1309167856"
}
