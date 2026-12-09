param([switch] $SetupOnly, [switch] $Stop, [switch] $DatabaseOnly)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)

function Invoke-Checked {
    param([string] $Command, [string[]] $Arguments)
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Command exited with code $LASTEXITCODE." }
}

function Test-LocalPort {
    param([int] $Port)
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $client.Connect('127.0.0.1', $Port)
        return $true
    } catch {
        return $false
    } finally {
        $client.Dispose()
    }
}

function New-LocalSecret {
    $bytes = New-Object byte[] 24
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
    } finally {
        $rng.Dispose()
    }
    return [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
}

$root = (Get-Location).Path
$local = Join-Path $root '.local'
$databaseDir = Join-Path $local 'postgres'
$databaseLog = Join-Path $local 'postgres.log'
$envFile = Join-Path $root '.env'
$modeFile = Join-Path $local 'managed'
$databasePort = 55432
$appPort = 3000
$utf8 = New-Object System.Text.UTF8Encoding($false)

if ($Stop -and -not (Test-Path -LiteralPath (Join-Path $databaseDir 'PG_VERSION'))) { return }
if ((Test-Path -LiteralPath $envFile) -and -not (Test-Path -LiteralPath $modeFile)) {
    throw 'A .env already exists. Use npm run db:migrate, npm run db:seed and npm start for an existing PostgreSQL instance.'
}

$bin = $env:SYTO_POSTGRES_BIN
if (-not $bin) {
    $onPath = Get-Command pg_ctl.exe -ErrorAction SilentlyContinue
    if ($onPath) { $bin = Split-Path -Parent $onPath.Source }
}
if (-not $bin) {
    $installationDir = Join-Path $env:ProgramFiles 'PostgreSQL'
    $installation = Get-ChildItem -LiteralPath $installationDir -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match '^\d+$' -and [int] $_.Name -ge 15 } |
        Sort-Object { [int] $_.Name } -Descending |
        Select-Object -First 1
    if ($installation) { $bin = Join-Path $installation.FullName 'bin' }
}
if (-not $bin -or -not (Test-Path -LiteralPath (Join-Path $bin 'pg_ctl.exe'))) {
    throw 'Install PostgreSQL 15+ or set SYTO_POSTGRES_BIN to its bin directory.'
}

$pgCtl = Join-Path $bin 'pg_ctl.exe'
$initDb = Join-Path $bin 'initdb.exe'
$psql = Join-Path $bin 'psql.exe'
$createDb = Join-Path $bin 'createdb.exe'

if ($Stop) {
    & $pgCtl -D $databaseDir status *> $null
    if ($LASTEXITCODE -eq 0) { Invoke-Checked $pgCtl @('-D', $databaseDir, '-m', 'fast', '-w', 'stop') }
    return
}

New-Item -Path $local -ItemType Directory -Force | Out-Null
if (-not (Test-Path -LiteralPath $envFile)) {
    if (Test-Path -LiteralPath (Join-Path $databaseDir 'PG_VERSION')) {
        throw 'Restore the matching .env for the existing local database.'
    }
    $dbPassword = New-LocalSecret
    $jwtSecret = New-LocalSecret
    $adminPassword = New-LocalSecret
    $settings = @"
DATABASE_URL="postgresql://syto:${dbPassword}@127.0.0.1:${databasePort}/syto?schema=public"
HOST=127.0.0.1
PORT=$appPort
JWT_SECRET="$jwtSecret"
SEED_ADMIN_EMAIL="admin@syto.test"
SEED_ADMIN_PASSWORD="$adminPassword"
"@
    [IO.File]::WriteAllText($modeFile, 'postgres', $utf8)
    [IO.File]::WriteAllText($envFile, $settings, $utf8)
}

$dbLine = Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1
if ($dbLine -notmatch ('^DATABASE_URL="postgresql://syto:([a-z0-9]+)@127\.0\.0\.1:' + $databasePort + '/syto\?schema=public"$')) {
    throw 'The developer database settings in .env have changed. Restore them or start the app with npm start.'
}
$dbPassword = $Matches[1]

if (-not (Test-Path -LiteralPath (Join-Path $databaseDir 'PG_VERSION'))) {
    $passwordFile = Join-Path $local 'init-password.txt'
    try {
        [IO.File]::WriteAllText($passwordFile, $dbPassword, $utf8)
        Invoke-Checked $initDb @('-D', $databaseDir, '-U', 'syto', '--pwfile', $passwordFile,
            '-A', 'scram-sha-256', '--encoding=UTF8', '--locale=C', '--locale-provider=icu', '--icu-locale=und')
    } finally {
        if (Test-Path -LiteralPath $passwordFile) { Remove-Item -LiteralPath $passwordFile }
    }
}

& $pgCtl -D $databaseDir status *> $null
if ($LASTEXITCODE -ne 0) {
    if (Test-LocalPort $databasePort) { throw "Port $databasePort is in use by another process." }
    Invoke-Checked $pgCtl @('-D', $databaseDir, '-l', $databaseLog, '-o', "-h 127.0.0.1 -p $databasePort", '-w', 'start')
}

$previousPassword = $env:PGPASSWORD
try {
    $env:PGPASSWORD = $dbPassword
    $connection = @('-h', '127.0.0.1', '-p', "$databasePort", '-U', 'syto')
    $exists = & $psql @connection -w -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = 'syto'"
    if ($LASTEXITCODE -ne 0) { throw 'Could not check the developer database.' }
    if (-not $exists) { Invoke-Checked $createDb ($connection + @('-w', 'syto')) }
} finally {
    $env:PGPASSWORD = $previousPassword
}
if ($DatabaseOnly) { return }

if (-not (Test-Path -LiteralPath 'node_modules/.bin/prisma.cmd')) {
    Invoke-Checked 'npm.cmd' @('ci')
}
Invoke-Checked 'npm.cmd' @('run', 'db:generate')
Invoke-Checked 'npm.cmd' @('run', 'db:migrate')
Invoke-Checked 'npm.cmd' @('run', 'db:seed')

if (-not $SetupOnly) { Invoke-Checked 'npm.cmd' @('start') }
