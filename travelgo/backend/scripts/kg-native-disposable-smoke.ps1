# TASK21.58 native smoke. Creates and removes its own unmounted disposable container.
$ErrorActionPreference = 'Stop'
$container = 'travelgo_kg_vector_disposable_smoke_2158'
$database = 'travelgo_kg_disposable_smoke_2158'
$password = [guid]::NewGuid().ToString('N')
$databasePath = (Resolve-Path (Join-Path $PSScriptRoot '../../database')).Path.Replace('\', '/')
$freeBytes = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory * 1KB
if ($freeBytes -lt 1.5GB) { throw 'KG_NATIVE_REQUIRES_1_5GB_FREE_RAM' }
$dockerBytes = [int64](docker info --format '{{.MemTotal}}')
if ($LASTEXITCODE -ne 0 -or $dockerBytes -lt 3GB) { throw 'KG_NATIVE_REQUIRES_3GB_DOCKER_VM_RAM' }
$started = $false

function Invoke-Psql([string]$sql) {
  docker exec $container psql -X -At -v ON_ERROR_STOP=1 -U postgres -d $database -c $sql
  if ($LASTEXITCODE -ne 0) { throw 'KG_NATIVE_PSQL_FAILED' }
}

try {
  $existing = docker ps -a --filter "name=^/$container$" --format '{{.Names}}'
  if ($existing) { throw 'KG_NATIVE_CONTAINER_ALREADY_EXISTS' }
  docker run --rm -d --name $container --memory=768m -p '127.0.0.1:15458:5432' -e "POSTGRES_PASSWORD=$password" -v "${databasePath}:/migration:ro" travelgo-kg-vector:disposable | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'KG_NATIVE_CONTAINER_START_FAILED' }
  $started = $true
  $ready = $false
  for ($i=0; $i -lt 30; $i++) {
    $ErrorActionPreference = 'Continue'
    docker exec $container psql -X -At -U postgres -d postgres -c 'SELECT 1' 2>$null | Out-Null
    $ErrorActionPreference = 'Stop'
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Seconds 1
  }
  if (-not $ready) { throw 'KG_NATIVE_DATABASE_NOT_READY' }
  docker exec $container psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -c "CREATE DATABASE $database" -c "COMMENT ON DATABASE $database IS 'travelgo-kg-vector-disposable-v1'" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'KG_NATIVE_DATABASE_CREATE_FAILED' }
  docker exec $container sh -c "for f in /migration/migrations/*.sql; do psql -X -q -v ON_ERROR_STOP=1 -U postgres -d $database -f `"`$f`" >/tmp/kg_migration_log 2>&1 || { tail -n 20 /tmp/kg_migration_log; exit 1; }; done" 
  if ($LASTEXITCODE -ne 0) { throw 'KG_NATIVE_BASE_MIGRATION_FAILED' }
  docker exec $container psql -X -q -v ON_ERROR_STOP=1 -U postgres -d $database -f /migration/gemini_budget/20261208_26_gemini_budget.candidate.sql
  if ($LASTEXITCODE -ne 0) { throw 'KG_NATIVE_BUDGET_MIGRATION_FAILED' }
  docker exec $container psql -X -q -v ON_ERROR_STOP=1 -U postgres -d $database -f /migration/kg_vector/20261212_27_kg_vector.candidate.sql
  if ($LASTEXITCODE -ne 0) { throw 'KG_NATIVE_SCHEMA_MIGRATION_FAILED' }
  Invoke-Psql "CREATE ROLE kg_index_worker LOGIN PASSWORD '$password'"
  docker exec $container psql -X -q -v ON_ERROR_STOP=1 -U postgres -d $database -f /migration/kg_vector/20261212_27_kg_vector_acl.candidate.sql
  if ($LASTEXITCODE -ne 0) { throw 'KG_NATIVE_ACL_FAILED' }
  Invoke-Psql "INSERT INTO places(name,slug,category,summary,city,province,address,latitude,longitude,hero_image) VALUES('KG Native Hotel','kg-native-2158','hotel','View biển','Vũng Tàu','Bà Rịa Vũng Tàu','Test address',10.35,107.08,'/test.jpg')"
  $env:NODE_ENV = 'test'
  $env:KG_INDEX_ENABLED = 'true'
  $env:KG_INDEX_LOCAL_EMBEDDING = 'true'
  $env:KG_INDEX_DATABASE_URL = "postgresql://kg_index_worker:$password@127.0.0.1:15458/$database"
  node (Join-Path $PSScriptRoot 'run-kg-indexer.cjs')
  if ($LASTEXITCODE -ne 0) { throw 'KG_NATIVE_INDEXER_FAILED' }
  $active = Invoke-Psql "SELECT count(*) FROM knowledge_graph_nodes WHERE node_type='Hotel' AND title='KG Native Hotel' AND publication_status='APPROVED'"
  if ($active -ne '1') { throw "KG_NATIVE_NODE_EXPECTED_1_GOT_$active" }
  $edges = Invoke-Psql "SELECT count(*) FROM knowledge_graph_edges e JOIN knowledge_graph_nodes n ON n.id=e.from_node WHERE n.title='KG Native Hotel' AND e.publication_status='APPROVED'"
  if ([int]$edges -lt 1) { throw 'KG_NATIVE_EDGE_MISSING' }
  $vectors = Invoke-Psql "SELECT count(*) FROM knowledge_embeddings e JOIN knowledge_graph_nodes n ON n.id=e.node_id WHERE n.title='KG Native Hotel' AND e.publication_status='APPROVED' AND e.embedding_model='travelgo-local-lexical'"
  if ($vectors -ne '1') { throw "KG_NATIVE_VECTOR_EXPECTED_1_GOT_$vectors" }
  Invoke-Psql "UPDATE places SET status='SUSPENDED' WHERE slug='kg-native-2158'" | Out-Null
  node (Join-Path $PSScriptRoot 'run-kg-indexer.cjs')
  if ($LASTEXITCODE -ne 0) { throw 'KG_NATIVE_REVOKE_INDEXER_FAILED' }
  $revoked = Invoke-Psql "SELECT count(*) FROM knowledge_graph_nodes WHERE node_type='Hotel' AND title='KG Native Hotel' AND publication_status='REVOKED'"
  if ($revoked -ne '1') { throw "KG_NATIVE_REVOKE_EXPECTED_1_GOT_$revoked" }
  $activeVectors = Invoke-Psql "SELECT count(*) FROM knowledge_embeddings e JOIN knowledge_graph_nodes n ON n.id=e.node_id WHERE n.title='KG Native Hotel' AND e.publication_status='APPROVED'"
  if ($activeVectors -ne '0') { throw 'KG_NATIVE_VECTOR_REVOKE_FAILED' }
  Write-Output 'KG_NATIVE_DISPOSABLE_SMOKE_PASS'
} finally {
  Remove-Item Env:KG_INDEX_DATABASE_URL, Env:KG_INDEX_ENABLED, Env:KG_INDEX_LOCAL_EMBEDDING -ErrorAction SilentlyContinue
  if ($started) {
    $ErrorActionPreference = 'Continue'
    docker stop $container 2>$null | Out-Null
  }
}
