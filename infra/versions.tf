terraform {
  required_version = "~> 1.13"

  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.30"
    }
  }

  # R2 through its S3 API. ci/cloudflare-env.mjs creates the bucket and sets the rest from
  # the one API token: AWS_ENDPOINT_URL_S3, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY.
  # https://developers.cloudflare.com/terraform/versioning-with-git/store-state-remotely/
  backend "s3" {
    bucket                      = "dial-in-tofu-state"
    key                         = "terraform.tfstate"
    region                      = "auto"
    use_lockfile                = true
    use_path_style              = true
    skip_credentials_validation = true
    skip_metadata_api_check     = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_s3_checksum            = true
  }
}

# Reads CLOUDFLARE_API_TOKEN.
provider "cloudflare" {}
