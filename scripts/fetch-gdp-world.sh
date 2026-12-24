#!/usr/bin/env bash
# 从世界银行 WDI 官方 API 下载原始数据到 data/_wb_*.json，然后运行 build-gdp-world.js
# 用法：bash scripts/fetch-gdp-world.sh
set -e
cd "$(dirname "$0")/.."
mkdir -p data
API="https://api.worldbank.org/v2"
COUNTRIES="USA;CHN;JPN;DEU;IND;GBR;FRA;ITA;RUS;CAN;BRA;KOR;AUS;ESP;MEX;IDN;TUR;SAU;ZAF;EGY"

curl -fsSL --max-time 120 "$API/country/all/indicator/NY.GDP.MKTP.CD?date=1970:2024&format=json&per_page=20000" -o "data/_wb_gdp_cd.json"
curl -fsSL --max-time 60  "$API/country?format=json&per_page=400" -o "data/_wb_countries.json"
for ind in NY.GDP.PCAP.PP.KD SP.DYN.LE00.IN SP.POP.TOTL; do
  curl -fsSL --max-time 120 "$API/country/$COUNTRIES/indicator/$ind?date=1970:2024&format=json&per_page=2000" -o "data/_wb_$ind.json"
done
node scripts/build-gdp-world.js
