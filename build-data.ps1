$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$promptPath = Join-Path $root "prompt.md"
$profilePath = Get-ChildItem -LiteralPath $root -Filter "*.json" | Select-Object -First 1 -ExpandProperty FullName
$outputPath = Join-Path $root "data.js"

if (-not (Test-Path -LiteralPath $promptPath)) {
  throw "找不到 prompt.md。"
}

if (-not $profilePath) {
  throw "找不到人格结果 JSON 文件。"
}

$promptText = Get-Content -Raw -LiteralPath $promptPath
$parts = $promptText -split '```json', 2

if ($parts.Count -ne 2) {
  throw "未能从 prompt.md 中提取题库 JSON 代码块。"
}

$jsonBlock = ($parts[1] -split '```', 2)[0].Trim()
$questions = $jsonBlock | ConvertFrom-Json
$profiles = Get-Content -Raw -LiteralPath $profilePath | ConvertFrom-Json

$payloadObject = [pscustomobject]@{
  questions = @($questions)
  profiles = @($profiles)
}

$payload = $payloadObject | ConvertTo-Json -Depth 100 -Compress

$content = "window.__YLTI_DATA__ = $payload;"
Set-Content -LiteralPath $outputPath -Value $content -Encoding UTF8

Write-Output "已生成 data.js"
