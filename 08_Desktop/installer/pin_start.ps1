param([Parameter(Mandatory = $true)][string]$ShortcutPath)

# 使用系统原生 Shell.Application COM 尝试把开始菜单快捷方式固定到开始屏幕。
# Windows 10 可用；Windows 11 已移除公开固定动词，此时以非 0 退出码静默降级，
# 由安装器提示用户手动固定，不影响安装成功。
$ErrorActionPreference = 'Stop'
try {
    if (-not (Test-Path -LiteralPath $ShortcutPath)) { exit 2 }
    $shell = New-Object -ComObject Shell.Application
    $folder = $shell.Namespace([System.IO.Path]::GetDirectoryName($ShortcutPath))
    if ($null -eq $folder) { exit 3 }
    $item = $folder.ParseName([System.IO.Path]::GetFileName($ShortcutPath))
    if ($null -eq $item) { exit 4 }

    $pinVerb = $null
    foreach ($verb in $item.Verbs()) {
        $name = ($verb.Name -replace '&', '')
        if ($name -match '(?i)pin to start|固定到开始|固定到「开始」|固定到 "开始"') {
            $pinVerb = $verb
            break
        }
    }
    if ($null -eq $pinVerb) { exit 5 }

    $pinVerb.DoIt()
    exit 0
} catch {
    Write-Output $_.Exception.Message
    exit 9
}
