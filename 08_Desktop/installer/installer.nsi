Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!include "Sections.nsh"

!define APP_NAME "个人工作流"
; 版本号可被命令行覆盖（CI：makensis /DAPP_VERSION=1.2.0 installer.nsi）
!ifndef APP_VERSION
  !define APP_VERSION "1.1.0"
!endif
!define APP_EXE "个人工作流.exe"
!define APP_PUBLISHER "Personal Workflow"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\PersonalWorkflow"
!define DATA_DIR "$APPDATA\个人工作流"

Name "${APP_NAME}"
BrandingText "${APP_NAME} ${APP_VERSION}"
OutFile "..\..\个人工作流-Setup-${APP_VERSION}.exe"
; 默认安装目录；可在安装向导中修改，也可用 /D=路径 指定。
; 不使用 InstallDirRegKey：每次安装都以向导/参数给出的目录为准，避免把更新误装到旧位置。
InstallDir "$LOCALAPPDATA\Programs\${APP_NAME}"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ShowInstDetails show
ShowUninstDetails show

VIProductVersion "1.1.0.0"
VIFileVersion "1.1.0.0"
VIAddVersionKey "ProductName" "${APP_NAME}"
VIAddVersionKey "FileDescription" "${APP_NAME} 安装程序"
VIAddVersionKey "FileVersion" "${APP_VERSION}"
VIAddVersionKey "ProductVersion" "${APP_VERSION}"
VIAddVersionKey "CompanyName" "${APP_PUBLISHER}"
VIAddVersionKey "LegalCopyright" "${APP_PUBLISHER}"

!define MUI_ICON "..\icons\icon.ico"
!define MUI_UNICON "..\icons\icon.ico"
!define MUI_ABORTWARNING
!define MUI_COMPONENTSPAGE_SMALLDESC
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "立即运行 ${APP_NAME}"
!define MUI_FINISHPAGE_LINK "用户数据不会被安装/更新覆盖；托盘菜单可打开数据目录"
!define MUI_FINISHPAGE_LINK_LOCATION ""

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "SimpChinese"

; 安装行为约定：
;   * 安装器只写入/替换「非用户组件」：${APP_EXE}、uninstall.exe、快捷方式、卸载注册表项；
;   * 目标文件夹若已有工作流用户数据（07_WebUI\store、Agent.md 等），进入「更新模式」：
;     仅替换程序组件，不改写、不删除任何用户数据，也不向该文件夹写入初始数据；
;   * 安装器从不执行 RMDir /r "$INSTDIR"，不递归删除目标文件夹任何内容。
Section "安装 ${APP_NAME}" SecMain
  SectionIn RO
  SetOutPath "$INSTDIR"
  SetOverwrite on

  ; 检测目标文件夹是否已有用户数据
  StrCpy $R0 "0"
  IfFileExists "$INSTDIR\07_WebUI\store\meta.json" 0 data_chk1
    StrCpy $R0 "1"
  data_chk1:
  IfFileExists "$INSTDIR\07_WebUI\store\*.json" 0 data_chk2
    StrCpy $R0 "1"
  data_chk2:
  IfFileExists "$INSTDIR\Agent.md" 0 data_chk3
    StrCpy $R0 "1"
  data_chk3:
  IfFileExists "$INSTDIR\00_收件箱.md" 0 data_chk_done
    StrCpy $R0 "1"
  data_chk_done:

  ${If} $R0 == "1"
    DetailPrint "检测到目标文件夹已有用户数据 → 更新模式：仅替换程序组件，用户数据原样保留。"
  ${Else}
    DetailPrint "全新安装：仅写入程序组件；工作流数据在首次启动时释放到数据目录（$APPDATA\个人工作流）。"
  ${EndIf}

  ; 若旧版 exe 正在运行：重命名后安装，旧文件重启时删除。
  ; 应用内「下载更新」会先退出再静默拉起本安装器，退出与文件释放之间可能有延迟，
  ; 因此静默模式下最多重试约 10 秒；仍失败则提示先退出。
  IfFileExists "$INSTDIR\${APP_EXE}" 0 no_old
    ClearErrors
    Rename "$INSTDIR\${APP_EXE}" "$INSTDIR\${APP_EXE}.old"
    IfErrors retry_rename
    Goto old_renamed
  retry_rename:
    StrCpy $R1 "0"
  retry_rename_loop:
    IntOp $R1 $R1 + 1
    Sleep 500
    ClearErrors
    Rename "$INSTDIR\${APP_EXE}" "$INSTDIR\${APP_EXE}.old"
    IfErrors 0 old_renamed
    IntCmp $R1 20 old_locked retry_rename_loop retry_rename_loop
  old_renamed:
    Delete /REBOOTOK "$INSTDIR\${APP_EXE}.old"
    Goto no_old
  old_locked:
    MessageBox MB_OK|MB_ICONSTOP "检测到「${APP_NAME}」正在运行。$\r$\n$\r$\n请先退出应用（右键任务栏右下角托盘图标 →「退出」），或稍等片刻后重新运行本安装程序。" /SD IDOK
    Abort
  no_old:

  File "/oname=${APP_EXE}" "..\target\release\workflow-desktop.exe"
  IfErrors copy_failed
  Goto copy_ok
  copy_failed:
    MessageBox MB_OK|MB_ICONSTOP "复制程序文件失败：$INSTDIR\${APP_EXE}$\r$\n请确认该文件未被占用且磁盘可写。" /SD IDOK
    Abort
  copy_ok:

  WriteUninstaller "$INSTDIR\uninstall.exe"

  ; 卸载快捷方式始终创建（由主程序组件负责）
  CreateDirectory "$SMPROGRAMS\${APP_NAME}"
  CreateShortCut "$SMPROGRAMS\${APP_NAME}\卸载 ${APP_NAME}.lnk" "$INSTDIR\uninstall.exe"

  ; 卸载信息（设置 → 应用 可见）
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\${APP_EXE}"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" "$\"$INSTDIR\uninstall.exe$\""
  WriteRegStr HKCU "${UNINST_KEY}" "QuietUninstallString" "$\"$INSTDIR\uninstall.exe$\" /S"
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" "$0"
  WriteRegStr HKCU "Software\${APP_NAME}" "InstallDir" "$INSTDIR"
SectionEnd

Section "创建桌面快捷方式" SecDesktop
  CreateShortCut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
  DetailPrint "已创建桌面快捷方式：$DESKTOP\${APP_NAME}.lnk"
SectionEnd

Section "添加到开始屏幕 / 开始菜单" SecStart
  CreateDirectory "$SMPROGRAMS\${APP_NAME}"
  CreateShortCut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0

  ; 通过系统原生 Shell.Application COM 尝试固定到开始屏幕；
  ; Windows 11 无公开固定动词时静默降级，保留开始菜单快捷方式。
  InitPluginsDir
  File "/oname=$PLUGINSDIR\pin_start.ps1" "pin_start.ps1"
  StrCpy $R9 "1"
  nsExec::ExecToStack 'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\pin_start.ps1" "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk"'
  Pop $R1
  Pop $R2
  ${If} $R1 == "0"
    StrCpy $R9 "0"
    DetailPrint "已固定「${APP_NAME}」到开始屏幕。"
  ${Else}
    DetailPrint "开始菜单快捷方式已创建；当前系统不支持自动固定开始屏幕磁贴（退出码 $R1），可在开始菜单手动固定。"
  ${EndIf}
SectionEnd

; 静默安装额外开关：/NoDesktopShortcut、/NoStartScreen（默认两项均选中）
Function .onInit
  StrCpy $R9 "0"
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/NoDesktopShortcut" $R1
  IfErrors 0 +2
    Goto init_chk_start
  !insertmacro UnselectSection ${SecDesktop}
  init_chk_start:
  ClearErrors
  ${GetOptions} $R0 "/NoStartScreen" $R1
  IfErrors 0 +2
    Goto init_done
  !insertmacro UnselectSection ${SecStart}
  init_done:
FunctionEnd

Function .onInstSuccess
  IfSilent pin_tip_done
  StrCmp $R9 "1" 0 pin_tip_done
    MessageBox MB_OK|MB_ICONINFORMATION "「${APP_NAME}」已加入开始菜单。$\r$\n$\r$\n当前 Windows 版本不支持自动固定开始屏幕磁贴。可在开始菜单右键「${APP_NAME}」→「固定到开始屏幕」。" /SD IDOK
  pin_tip_done:
FunctionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecMain} "核心程序（必需）：安装 ${APP_NAME} 主程序与卸载器，不覆盖任何已有用户数据。"
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} "在桌面创建「${APP_NAME}」图标，双击即可启动。"
  !insertmacro MUI_DESCRIPTION_TEXT ${SecStart} "加入开始菜单（开始屏幕可搜索），并尝试固定为开始屏幕磁贴。"
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  ; 仅移除程序组件与快捷方式；用户数据（安装目录内或 %APPDATA%\个人工作流）一律不自动删除
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "PersonalWorkflow"

  Delete "$DESKTOP\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${APP_NAME}\卸载 ${APP_NAME}.lnk"
  RMDir "$SMPROGRAMS\${APP_NAME}"

  IfFileExists "$INSTDIR\${APP_EXE}" 0 no_exe
    Rename "$INSTDIR\${APP_EXE}" "$INSTDIR\${APP_EXE}.old"
    Delete /REBOOTOK "$INSTDIR\${APP_EXE}.old"
  no_exe:
  Delete "$INSTDIR\${APP_EXE}"
  Delete "$INSTDIR\uninstall.exe"
  ; 仅当目录已为空时才移除；目录内若有用户数据/其他文件则原样保留
  RMDir "$INSTDIR"
  IfFileExists "$INSTDIR\*.*" 0 inst_clean
    DetailPrint "安装目录 $INSTDIR 内仍有数据/其他文件，未做任何删除，已原样保留。"
  inst_clean:

  DeleteRegKey HKCU "${UNINST_KEY}"
  DeleteRegKey HKCU "Software\${APP_NAME}"

  ; 独立数据目录：非静默卸载时询问，默认保留；静默卸载保留
  IfSilent keep_data
  IfFileExists "${DATA_DIR}\*.*" 0 keep_data
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "是否同时删除独立数据文件夹？$\r$\n$\r$\n${DATA_DIR}$\r$\n$\r$\n其中包含全部记录、Markdown 镜像与备份。选择「否」将保留，之后重装可继续使用。" /SD IDNO IDYES del_data IDNO keep_data
  del_data:
    RMDir /r "${DATA_DIR}"
  keep_data:
SectionEnd
