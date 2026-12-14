#!/usr/bin/env bash
# Cópia dos ARQUIVOS do Storage do Supabase (o backup do banco só leva os metadados de storage.objects).
# Usa o protocolo S3 do Supabase Storage com chaves S3 próprias — elas dão acesso só ao Storage, nunca ao banco
# nem ao Auth (menos poder que a chave service_role). Só LÊ: lista e baixa; nada é apagado ou enviado.
#
# Uso:  STORAGE_S3_ENDPOINT='https://<ref>.storage.supabase.co/storage/v1/s3' \
#       STORAGE_S3_REGION='sa-east-1' AWS_ACCESS_KEY_ID='…' AWS_SECRET_ACCESS_KEY='…' \
#       ./ops/backup/storage-backup.sh <pasta-destino>
# Gera <pasta>/<bucket>/… com os arquivos, MANIFEST.txt (caminho, tamanho) e SHA256SUMS.
# Requisitos: AWS CLI v2 (já vem nos runners do GitHub), sha256sum.
set -euo pipefail
: "${STORAGE_S3_ENDPOINT:?Defina STORAGE_S3_ENDPOINT}"
: "${AWS_ACCESS_KEY_ID:?Defina AWS_ACCESS_KEY_ID (chave S3 do Storage)}"
: "${AWS_SECRET_ACCESS_KEY:?Defina AWS_SECRET_ACCESS_KEY (chave S3 do Storage)}"
export AWS_DEFAULT_REGION="${STORAGE_S3_REGION:-sa-east-1}" AWS_EC2_METADATA_DISABLED=true AWS_PAGER=''
OUT="${1:?Informe a pasta de destino}"
mkdir -p "$OUT" && chmod 700 "$OUT"
S3=(aws s3 --endpoint-url "$STORAGE_S3_ENDPOINT" --only-show-errors)

BUCKETS="$(aws s3api list-buckets --endpoint-url "$STORAGE_S3_ENDPOINT" --query 'Buckets[].Name' --output text | tr '\t' '\n' | sed '/^$/d;/^None$/d')"
n=0
for b in $BUCKETS; do
  mkdir -p "$OUT/$b"
  "${S3[@]}" sync "s3://$b" "$OUT/$b"
  n=$((n + 1))
done
# Manifesto e somas: sem nomes de pessoas nos logs — só contagens vão para a saída padrão.
(cd "$OUT" && find . -type f ! -name MANIFEST.txt ! -name SHA256SUMS -printf '%P\t%s\n' | sort > MANIFEST.txt)
(cd "$OUT" && find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 -r sha256sum > SHA256SUMS)
files="$(wc -l < "$OUT/MANIFEST.txt")"
bytes="$(awk -F'\t' '{s+=$2} END {print s+0}' "$OUT/MANIFEST.txt")"
echo "✓ Storage: $n bucket(s), $files arquivo(s), $bytes bytes"
