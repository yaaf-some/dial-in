# OpenTofu owns what must outlive a deploy. The Worker, its cron and its hostname belong to
# cloudflare.config.ts. There is no cloudflare_workers_custom_domain here on purpose:
# `cf deploy` already claims dialin.yaafsome.fyi, and two owners would undo each other.

resource "cloudflare_d1_database" "production" {
  account_id = var.cloudflare_account_id
  name       = "dial-in"

  # Cloudflare's default, written out. Left unset, provider 5.30 plans a change every time.
  read_replication = { mode = "disabled" }

  lifecycle {
    prevent_destroy = true
  }
}

resource "cloudflare_workers_kv_namespace" "production" {
  account_id = var.cloudflare_account_id
  title      = "dial-in-config"

  lifecycle {
    prevent_destroy = true
  }
}

# Shared by every pull request preview. Nothing in them is worth keeping.
resource "cloudflare_d1_database" "preview" {
  account_id       = var.cloudflare_account_id
  name             = "dial-in-preview"
  read_replication = { mode = "disabled" }
}

resource "cloudflare_workers_kv_namespace" "preview" {
  account_id = var.cloudflare_account_id
  title      = "dial-in-preview-config"
}

# No cloudflare_ruleset for rate limiting. The Free plan allows one such rule per zone, and
# another app on yaafsome.fyi already uses it. Taking over that phase here would delete its
# rule, so Dial-In limits requests inside the Worker. See docs/adr/004.
