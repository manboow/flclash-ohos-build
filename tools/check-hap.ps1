# Offline payload comparison for this AI-Guard build. Does not check signer or validity.
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true,Position=0)]
    [string]$Hap
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$expected = [ordered]@{
    'module.json' = 'f76629c9db0988e14984cef808e9f6302d2a14d872c95a95ae276b5d15290cdb'
    'libs/arm64-v8a/libnative.so' = 'f76ca0a9da0462161f141028ef50dbc778f80448dfca7ab545a829b9c91aa2bf'
    'libs/arm64-v8a/libconcord.so' = '2c8d8975b1fce92642b4bd177384c985ca9d036a13748b917c97db06467daf9b'
    'libs/arm64-v8a/libconcord_tsnet.so' = '5e9072ecf550ac1fa12f60caf0c90ec3b115242488bc88aeef176e2a5bc15eea'
    'libs/arm64-v8a/libsqlite3.so' = '9d861185c066e5a81b3c4f4b3582323f8594fc7f58f91b13155cfadb73c125ff'
    'libs/arm64-v8a/libflutter.so' = 'ef0a97619ef4057e2d63f038e8bfedbc651d7eaba7f0431af3c4b350bd53e2aa'
    'libs/arm64-v8a/libapp.so' = 'a1e1429d48e83ba5a7dc1a70afc81ddf61b85ca9d2cd5e4ba23b0f2ba67b6f76'
    'libs/arm64-v8a/libcore.so' = '2860d7ceb0194ba8957f90c740de4f68f1a9a0c44cc71e4c7ab3fc07e2af2670'
    'libs/arm64-v8a/libc++_shared.so' = 'f69947af100b652e349ae51e4a4888bcc7a327db9085272d318176ef1782bf0f'
    'resources/base/profile/startup_config.json' = '29d6ada4db9970936e8a3465297156b22f92b6165fb6771c2dba986ee388c051'
    'ets/widgets.abc' = '36f74e216c02f4e303edaa2e5a7607506273ecc976ce001171044b56f871d6fb'
    'ets/modules.abc' = 'd2b1ad6b50f3ded1d34cdf3c233cbbd2cf0d8a97187297137a42152d04efd3a1'
    'pack.info' = 'e35804e1d20d0f05fdc846b0ed0341281ede2357fee7c94035351d556ace410c'
}
$path = (Resolve-Path -LiteralPath $Hap -ErrorAction Stop).ProviderPath
$archive = [IO.Compression.ZipFile]::OpenRead($path)
try {
    $mismatched = @()
    foreach ($key in $expected.Keys) {
        $files = @($archive.Entries | Where-Object { $_.FullName -ceq $key })
        if ($files.Count -ne 1) {
            $mismatched += $key
            continue
        }
        $stream = $files[0].Open()
        try {
            $hash = (Get-FileHash -Algorithm SHA256 -InputStream $stream).Hash
            if ($hash -ne $expected[$key]) { $mismatched += $key }
        }
        finally { $stream.Dispose() }
    }
    if ($mismatched.Count -gt 0) {
        throw ('Payload mismatch, inspect before installation. Changed or missing: ' + ($mismatched -join ', '))
    }
    'PASS AI-Guard 0.9.7 build ce9ebe8, 13 checked entries match. Signing status is not checked.'
}
finally { $archive.Dispose() }
