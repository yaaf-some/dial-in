output "d1_database_id" {
  value = cloudflare_d1_database.production.id
}

output "kv_namespace_id" {
  value = cloudflare_workers_kv_namespace.production.id
}

output "preview_d1_database_id" {
  value = cloudflare_d1_database.preview.id
}

output "preview_kv_namespace_id" {
  value = cloudflare_workers_kv_namespace.preview.id
}
