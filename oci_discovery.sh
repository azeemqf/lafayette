#!/bin/bash
# =============================================================================
# OCI Infrastructure Discovery Script
# Run in OCI Cloud Shell — outputs a single JSON file for architecture review
# Usage: bash oci_discovery.sh [COMPARTMENT_OCID]
#   If COMPARTMENT_OCID is omitted the tenancy root is used.
# =============================================================================

set -euo pipefail

# ---------- helpers -----------------------------------------------------------
log()  { echo "[INFO]  $*" >&2; }
warn() { echo "[WARN]  $*" >&2; }

require_cmd() { command -v "$1" &>/dev/null || { echo "ERROR: '$1' not found. Run this script in OCI Cloud Shell." >&2; exit 1; }; }
require_cmd oci
require_cmd jq
require_cmd python3

# ---------- resolve compartment -----------------------------------------------
TENANCY_OCID=$(oci iam account get --query 'data."home-region-url"' 2>/dev/null | tr -d '"' || true)
TENANCY_OCID=$(oci iam tenancy get --tenancy-id "$(oci iam account get --query 'data.id' --raw-output 2>/dev/null)" --query 'data.id' --raw-output 2>/dev/null || true)

# Simpler approach: derive tenancy from the CLI config
if [[ -z "${TENANCY_OCID:-}" ]]; then
  TENANCY_OCID=$(oci iam region list --query 'data[0]' --raw-output 2>/dev/null | python3 -c "
import sys, subprocess, json
r = subprocess.run(['oci','iam','tenancy','get','--tenancy-id',
    open(os.path.expanduser('~/.oci/config')).read().split('tenancy=')[1].split()[0]],
    capture_output=True, text=True)
" 2>/dev/null || true)
fi

# Fallback: read tenancy from OCI config file
if [[ -z "${TENANCY_OCID:-}" ]]; then
  TENANCY_OCID=$(grep -m1 '^tenancy=' ~/.oci/config 2>/dev/null | cut -d= -f2 | tr -d '[:space:]' || true)
fi

COMPARTMENT_OCID="${1:-$TENANCY_OCID}"

if [[ -z "$COMPARTMENT_OCID" ]]; then
  echo "ERROR: Could not detect tenancy OCID. Pass it as argument: bash oci_discovery.sh <compartment_ocid>" >&2
  exit 1
fi

log "Discovering resources in compartment: $COMPARTMENT_OCID"

# ---------- output file -------------------------------------------------------
TIMESTAMP=$(date -u +"%Y%m%dT%H%M%SZ")
OUTPUT_FILE="oci_discovery_${TIMESTAMP}.json"
TEMP_DIR=$(mktemp -d)
trap 'rm -rf "$TEMP_DIR"' EXIT

# ---------- safe OCI query wrapper -------------------------------------------
oci_query() {
  # oci_query <description> <oci_cli_args...>
  local desc="$1"; shift
  log "Collecting: $desc"
  local result
  result=$(oci "$@" 2>/dev/null) || { warn "Skipped (no access or empty): $desc"; echo '{"data":[]}'; return; }
  # Normalise: some commands return {"data": [...]} others return {"data": {...}}
  echo "$result"
}

# ---------- list sub-compartments recursively ---------------------------------
log "Listing all compartments..."
ALL_COMPARTMENTS=$(oci iam compartment list \
  --compartment-id "$COMPARTMENT_OCID" \
  --compartment-id-in-subtree true \
  --lifecycle-state ACTIVE \
  --all 2>/dev/null || echo '{"data":[]}')

COMPARTMENT_IDS=$(echo "$ALL_COMPARTMENTS" | jq -r '.data[].id // empty')
# Include root compartment itself
ALL_COMPARTMENT_IDS="$COMPARTMENT_OCID"$'\n'"$COMPARTMENT_IDS"

# ---------- collect per-compartment resources ---------------------------------
collect_per_compartment() {
  local cid="$1"
  local cname
  cname=$(echo "$ALL_COMPARTMENTS" | jq -r --arg id "$cid" '.data[] | select(.id==$id) | .name // "root"' | head -1)
  [[ -z "$cname" ]] && cname="root"
  log "  -> compartment: $cname ($cid)"

  local f="$TEMP_DIR/compartment_${cid}.json"

  # Compute
  local instances
  instances=$(oci compute instance list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Enrich each instance with its VNIC attachments and attached volumes
  local enriched_instances
  enriched_instances=$(echo "$instances" | jq '[.data[] | . as $inst | {
    id: .id,
    display_name: ."display-name",
    lifecycle_state: ."lifecycle-state",
    shape: .shape,
    shape_config: ."shape-config",
    availability_domain: ."availability-domain",
    fault_domain: ."fault-domain",
    region: .region,
    time_created: ."time-created",
    image_id: ."image-id",
    metadata: .metadata,
    freeform_tags: ."freeform-tags",
    defined_tags: ."defined-tags",
    compartment_id: ."compartment-id"
  }]')

  # VCNs
  local vcns
  vcns=$(oci network vcn list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Subnets
  local subnets
  subnets=$(oci network subnet list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Security Lists
  local security_lists
  security_lists=$(oci network security-list list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # NSGs
  local nsgs
  nsgs=$(oci network nsg list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Route Tables
  local route_tables
  route_tables=$(oci network route-table list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Internet Gateways
  local igws
  igws=$(oci network internet-gateway list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # NAT Gateways
  local nats
  nats=$(oci network nat-gateway list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Service Gateways
  local sgws
  sgws=$(oci network service-gateway list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Local Peering Gateways
  local lpgs
  lpgs=$(oci network local-peering-gateway list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # DRGs
  local drgs
  drgs=$(oci network drg list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Load Balancers (LBaaS)
  local lbs
  lbs=$(oci lb load-balancer list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Network Load Balancers
  local nlbs
  nlbs=$(oci nlb network-load-balancer list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Block Volumes
  local volumes
  volumes=$(oci bv volume list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Volume Attachments
  local vol_attachments
  vol_attachments=$(oci compute volume-attachment list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Boot Volumes
  local boot_volumes
  boot_volumes=$(oci bv boot-volume list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # VNIC Attachments
  local vnic_attachments
  vnic_attachments=$(oci compute vnic-attachment list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Object Storage Buckets
  local buckets
  local namespace
  namespace=$(oci os ns get --query 'data' --raw-output 2>/dev/null || echo "")
  if [[ -n "$namespace" ]]; then
    buckets=$(oci os bucket list --compartment-id "$cid" --namespace-name "$namespace" --all 2>/dev/null || echo '{"data":[]}')
  else
    buckets='{"data":[]}'
  fi

  # File Storage
  local fss_systems
  fss_systems=$(oci fs file-system list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  local fss_mounts
  fss_mounts=$(oci fs mount-target list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Database Services
  local db_systems
  db_systems=$(oci db system list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  local autonomous_dbs
  autonomous_dbs=$(oci db autonomous-database list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  local mysql_dbs
  mysql_dbs=$(oci mysql db-system list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # OKE Clusters
  local oke_clusters
  oke_clusters=$(oci ce cluster list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  local oke_nodepools
  oke_nodepools=$(oci ce node-pool list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # API Gateway
  local api_gateways
  api_gateways=$(oci api-gateway gateway list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  local api_deployments
  api_deployments=$(oci api-gateway deployment list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Functions (OCI Functions / FaaS)
  local fn_apps
  fn_apps=$(oci fn application list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Streaming
  local streams
  streams=$(oci streaming admin stream list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Notifications
  local notification_topics
  notification_topics=$(oci ons topic list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Monitoring Alarms
  local alarms
  alarms=$(oci monitoring alarm list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Logging Log Groups
  local log_groups
  log_groups=$(oci logging log-group list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Vault / KMS
  local vaults
  vaults=$(oci kms management vault list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # DNS Zones
  local dns_zones
  dns_zones=$(oci dns zone list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # WAF Policies
  local waf_policies
  waf_policies=$(oci waf web-app-firewall-policy list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Bastion
  local bastions
  bastions=$(oci bastion bastion list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Certificates
  local certs
  certs=$(oci certs-mgmt certificate list --compartment-id "$cid" --all 2>/dev/null || echo '{"data":[]}')

  # Build a compartment object
  jq -n \
    --arg compartment_id "$cid" \
    --arg compartment_name "$cname" \
    --argjson instances "$enriched_instances" \
    --argjson vcns "$(echo "$vcns" | jq '.data // []')" \
    --argjson subnets "$(echo "$subnets" | jq '.data // []')" \
    --argjson security_lists "$(echo "$security_lists" | jq '.data // []')" \
    --argjson nsgs "$(echo "$nsgs" | jq '.data // []')" \
    --argjson route_tables "$(echo "$route_tables" | jq '.data // []')" \
    --argjson igws "$(echo "$igws" | jq '.data // []')" \
    --argjson nats "$(echo "$nats" | jq '.data // []')" \
    --argjson sgws "$(echo "$sgws" | jq '.data // []')" \
    --argjson lpgs "$(echo "$lpgs" | jq '.data // []')" \
    --argjson drgs "$(echo "$drgs" | jq '.data // []')" \
    --argjson load_balancers "$(echo "$lbs" | jq '.data // []')" \
    --argjson network_load_balancers "$(echo "$nlbs" | jq '.data // []')" \
    --argjson block_volumes "$(echo "$volumes" | jq '.data // []')" \
    --argjson volume_attachments "$(echo "$vol_attachments" | jq '.data // []')" \
    --argjson boot_volumes "$(echo "$boot_volumes" | jq '.data // []')" \
    --argjson vnic_attachments "$(echo "$vnic_attachments" | jq '.data // []')" \
    --argjson buckets "$(echo "$buckets" | jq '.data // []')" \
    --argjson fss_systems "$(echo "$fss_systems" | jq '.data // []')" \
    --argjson fss_mounts "$(echo "$fss_mounts" | jq '.data // []')" \
    --argjson db_systems "$(echo "$db_systems" | jq '.data // []')" \
    --argjson autonomous_dbs "$(echo "$autonomous_dbs" | jq '.data // []')" \
    --argjson mysql_dbs "$(echo "$mysql_dbs" | jq '.data // []')" \
    --argjson oke_clusters "$(echo "$oke_clusters" | jq '.data // []')" \
    --argjson oke_nodepools "$(echo "$oke_nodepools" | jq '.data // []')" \
    --argjson api_gateways "$(echo "$api_gateways" | jq '.data // []')" \
    --argjson api_deployments "$(echo "$api_deployments" | jq '.data // []')" \
    --argjson fn_apps "$(echo "$fn_apps" | jq '.data // []')" \
    --argjson streams "$(echo "$streams" | jq '.data // []')" \
    --argjson notification_topics "$(echo "$notification_topics" | jq '.data // []')" \
    --argjson alarms "$(echo "$alarms" | jq '.data // []')" \
    --argjson log_groups "$(echo "$log_groups" | jq '.data // []')" \
    --argjson vaults "$(echo "$vaults" | jq '.data // []')" \
    --argjson dns_zones "$(echo "$dns_zones" | jq '.data // []')" \
    --argjson waf_policies "$(echo "$waf_policies" | jq '.data // []')" \
    --argjson bastions "$(echo "$bastions" | jq '.data // []')" \
    --argjson certs "$(echo "$certs" | jq '.data // []')" \
    '{
      compartment_id: $compartment_id,
      compartment_name: $compartment_name,
      compute: { instances: $instances },
      networking: {
        vcns: $vcns,
        subnets: $subnets,
        security_lists: $security_lists,
        network_security_groups: $nsgs,
        route_tables: $route_tables,
        internet_gateways: $igws,
        nat_gateways: $nats,
        service_gateways: $sgws,
        local_peering_gateways: $lpgs,
        dynamic_routing_gateways: $drgs,
        vnic_attachments: $vnic_attachments
      },
      load_balancing: {
        load_balancers: $load_balancers,
        network_load_balancers: $network_load_balancers
      },
      storage: {
        block_volumes: $block_volumes,
        volume_attachments: $volume_attachments,
        boot_volumes: $boot_volumes,
        object_storage_buckets: $buckets,
        file_storage_systems: $fss_systems,
        file_storage_mount_targets: $fss_mounts
      },
      database: {
        db_systems: $db_systems,
        autonomous_databases: $autonomous_dbs,
        mysql_db_systems: $mysql_dbs
      },
      containers: {
        oke_clusters: $oke_clusters,
        oke_node_pools: $oke_nodepools
      },
      integration: {
        api_gateways: $api_gateways,
        api_deployments: $api_deployments,
        function_apps: $fn_apps,
        streams: $streams,
        notification_topics: $notification_topics
      },
      observability: {
        alarms: $alarms,
        log_groups: $log_groups
      },
      security: {
        vaults: $vaults,
        waf_policies: $waf_policies,
        bastions: $bastions,
        certificates: $certs
      },
      dns: { zones: $dns_zones }
    }' > "$f"

  echo "$f"
}

# ---------- collect VNIC details for all instances ---------------------------
collect_vnic_details() {
  local all_vnic_attachments="$1"
  local vnic_details=()

  while IFS= read -r vnic_id; do
    [[ -z "$vnic_id" ]] && continue
    local vnic
    vnic=$(oci network vnic get --vnic-id "$vnic_id" 2>/dev/null | jq '.data // {}' || echo '{}')
    vnic_details+=("$vnic")
  done < <(echo "$all_vnic_attachments" | jq -r '.[]["vnic-id"] // empty')

  printf '%s\n' "${vnic_details[@]}" | jq -s '.'
}

# ---------- collect NSG rules for all NSGs -----------------------------------
collect_nsg_rules() {
  local compartment_data_file="$1"
  local nsg_ids
  nsg_ids=$(jq -r '.networking.network_security_groups[].id // empty' "$compartment_data_file")

  local nsg_rules=[]
  while IFS= read -r nsg_id; do
    [[ -z "$nsg_id" ]] && continue
    local rules
    rules=$(oci network nsg rules list --nsg-id "$nsg_id" --all 2>/dev/null | jq --arg id "$nsg_id" '{nsg_id: $id, rules: (.data // [])}' || echo "{\"nsg_id\":\"$nsg_id\",\"rules\":[]}")
    nsg_rules=$(echo "$nsg_rules" | jq --argjson r "$rules" '. + [$r]')
  done <<< "$nsg_ids"

  echo "$nsg_rules"
}

# ---------- collect LB backend details ---------------------------------------
collect_lb_backends() {
  local lb_id="$1"
  oci lb backend-set list --load-balancer-id "$lb_id" 2>/dev/null | jq '.data // []' || echo '[]'
}

# ---------- tenancy-level resources ------------------------------------------
log "Collecting tenancy-level resources..."

TENANCY_OCID_ACTUAL=$(grep -m1 '^tenancy=' ~/.oci/config 2>/dev/null | cut -d= -f2 | tr -d '[:space:]' || echo "")

HOME_REGION=$(oci iam region-subscription list --query 'data[?\"is-home-region\"].\"region-name\" | [0]' --raw-output 2>/dev/null || echo "unknown")

TENANCY_INFO=$(oci iam tenancy get --tenancy-id "$TENANCY_OCID_ACTUAL" 2>/dev/null || echo '{"data":{}}')

# IAM Users
IAM_USERS=$(oci iam user list --all 2>/dev/null || echo '{"data":[]}')

# IAM Groups
IAM_GROUPS=$(oci iam group list --all 2>/dev/null || echo '{"data":[]}')

# IAM Policies (tenancy-level)
IAM_POLICIES=$(oci iam policy list --compartment-id "$TENANCY_OCID_ACTUAL" --all 2>/dev/null || echo '{"data":[]}')

# Dynamic Groups
DYNAMIC_GROUPS=$(oci iam dynamic-group list --all 2>/dev/null || echo '{"data":[]}')

# Subscribed Regions
REGIONS=$(oci iam region-subscription list 2>/dev/null || echo '{"data":[]}')

# Availability Domains for root compartment
ADS=$(oci iam availability-domain list --compartment-id "${COMPARTMENT_OCID}" 2>/dev/null || echo '{"data":[]}')

# ---------- main loop: collect per compartment --------------------------------
COMPARTMENT_FILES=()
while IFS= read -r cid; do
  [[ -z "$cid" ]] && continue
  f=$(collect_per_compartment "$cid")
  COMPARTMENT_FILES+=("$f")
done <<< "$ALL_COMPARTMENT_IDS"

# ---------- enrich with VNIC & NSG details -----------------------------------
log "Enriching VNIC and NSG data..."
ENRICHED_COMPARTMENTS="[]"
for f in "${COMPARTMENT_FILES[@]}"; do
  [[ ! -f "$f" ]] && continue

  # NSG rules
  nsg_rules=$(collect_nsg_rules "$f")

  # Enrich compartment object with nsg_rules
  enriched=$(jq --argjson nsg_rules "$nsg_rules" \
    '.networking.nsg_rules = $nsg_rules' "$f")

  # LB backends
  lb_enriched=$(echo "$enriched" | jq -c '.load_balancing.load_balancers[]? | .id // empty' | while IFS= read -r lb_id; do
    backends=$(collect_lb_backends "$lb_id")
    jq -n --arg id "$lb_id" --argjson b "$backends" '{id: $id, backends: $b}'
  done | jq -s '.')

  enriched=$(echo "$enriched" | jq --argjson lb_backends "$lb_enriched" '.load_balancing.lb_backend_sets = $lb_backends')

  ENRICHED_COMPARTMENTS=$(echo "$ENRICHED_COMPARTMENTS" | jq --argjson c "$enriched" '. + [$c]')
done

# ---------- assemble final document ------------------------------------------
log "Assembling final discovery document..."

OBJECT_STORAGE_NAMESPACE=$(oci os ns get --query 'data' --raw-output 2>/dev/null || echo "")

jq -n \
  --arg discovery_timestamp "$TIMESTAMP" \
  --arg compartment_scope "$COMPARTMENT_OCID" \
  --arg home_region "$HOME_REGION" \
  --arg object_storage_namespace "$OBJECT_STORAGE_NAMESPACE" \
  --argjson tenancy "$(echo "$TENANCY_INFO" | jq '.data // {}')" \
  --argjson regions "$(echo "$REGIONS" | jq '.data // []')" \
  --argjson availability_domains "$(echo "$ADS" | jq '.data // []')" \
  --argjson iam_users "$(echo "$IAM_USERS" | jq '.data // []')" \
  --argjson iam_groups "$(echo "$IAM_GROUPS" | jq '.data // []')" \
  --argjson iam_policies "$(echo "$IAM_POLICIES" | jq '.data // []')" \
  --argjson dynamic_groups "$(echo "$DYNAMIC_GROUPS" | jq '.data // []')" \
  --argjson compartments "$(echo "$ALL_COMPARTMENTS" | jq '.data // []')" \
  --argjson resources "$ENRICHED_COMPARTMENTS" \
  '{
    meta: {
      discovery_timestamp: $discovery_timestamp,
      compartment_scope: $compartment_scope,
      home_region: $home_region,
      object_storage_namespace: $object_storage_namespace,
      script_version: "1.0.0"
    },
    tenancy: $tenancy,
    iam: {
      users: $iam_users,
      groups: $iam_groups,
      policies: $iam_policies,
      dynamic_groups: $dynamic_groups
    },
    regions: $regions,
    availability_domains: $availability_domains,
    compartments: $compartments,
    resources_by_compartment: $resources
  }' > "$OUTPUT_FILE"

# ---------- summary -----------------------------------------------------------
log "Done."
echo ""
echo "========================================================"
echo "  Discovery complete: $OUTPUT_FILE"
echo "========================================================"
echo ""

# Print a quick resource count summary
echo "Resource Summary:"
echo "-----------------"
jq -r '
  .resources_by_compartment[] |
  "Compartment: \(.compartment_name)",
  "  Compute instances:    \(.compute.instances | length)",
  "  VCNs:                 \(.networking.vcns | length)",
  "  Subnets:              \(.networking.subnets | length)",
  "  Load balancers:       \(.load_balancing.load_balancers | length)",
  "  Block volumes:        \(.storage.block_volumes | length)",
  "  Object buckets:       \(.storage.object_storage_buckets | length)",
  "  DB systems:           \(.database.db_systems | length)",
  "  Autonomous DBs:       \(.database.autonomous_databases | length)",
  "  OKE clusters:         \(.containers.oke_clusters | length)",
  "  API Gateways:         \(.integration.api_gateways | length)",
  ""
' "$OUTPUT_FILE"

echo "Upload '$OUTPUT_FILE' and share it to generate the architecture document."
