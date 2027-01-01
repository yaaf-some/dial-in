variable "cloudflare_account_id" {
  description = "Account that owns every resource. CI derives it from the API token."
  type        = string
  # Not a credential. Marked so that it stays out of plans posted on a public repository.
  sensitive = true
}
