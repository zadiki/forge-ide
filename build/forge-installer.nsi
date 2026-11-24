; Forge for Windows: installer script (compiled with makensis; no Wine needed).
; Usage: makensis -DVERSION=1.3.0 -DSRCDIR=<path to win-unpacked> -DOUTFILE=<setup.exe> -DICON=<icon.ico> forge-installer.nsi
Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64

!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"

!define APPNAME "Forge"
!define APPEXE "Forge.exe"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Forge"

Name "${APPNAME}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\Forge"
InstallDirRegKey HKCU "Software\Forge" "InstallDir"
BrandingText "Forge ${VERSION}"

VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Forge"
VIAddVersionKey "FileDescription" "Forge Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "CompanyName" "Forge"
VIAddVersionKey "LegalCopyright" "Forge"

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APPEXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Start Forge"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!define MUI_COMPONENTSPAGE_NODESC
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

; Forge must not be running while its files are replaced
!macro CloseForge
  nsExec::Exec 'cmd /c tasklist /FI "IMAGENAME eq ${APPEXE}" | find /I "${APPEXE}" >nul'
  Pop $0
  ${If} $0 == 0
    MessageBox MB_OKCANCEL|MB_ICONINFORMATION "Forge is running. Click OK to close it and continue (your work and terminals are saved and restored next time)." IDOK +2
    Abort
    nsExec::Exec 'taskkill /IM ${APPEXE}'
    Sleep 2500
    nsExec::Exec 'taskkill /F /IM ${APPEXE}'
    Sleep 500
  ${EndIf}
!macroend

Function .onInit
  !insertmacro CloseForge
FunctionEnd

Section "Forge (required)" SecMain
  SectionIn RO
  SetOutPath "$INSTDIR"
  ; Remove files from an older version, but keep user data (it lives in %APPDATA%\Forge, not here)
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  File /r "${SRCDIR}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall Forge.exe"

  CreateDirectory "$SMPROGRAMS"
  CreateShortCut "$SMPROGRAMS\Forge.lnk" "$INSTDIR\${APPEXE}" "" "$INSTDIR\${APPEXE}" 0

  WriteRegStr HKCU "Software\Forge" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName" "Forge"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTKEY}" "Publisher" "Forge"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\${APPEXE}"
  WriteRegStr HKCU "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Uninstall Forge.exe"'
  WriteRegStr HKCU "${UNINSTKEY}" "QuietUninstallString" '"$INSTDIR\Uninstall Forge.exe" /S'
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNINSTKEY}" "EstimatedSize" "$0"
SectionEnd

Section "Desktop shortcut" SecDesktop
  CreateShortCut "$DESKTOP\Forge.lnk" "$INSTDIR\${APPEXE}" "" "$INSTDIR\${APPEXE}" 0
SectionEnd

Section "Add $\"Open with Forge$\" to folders in File Explorer" SecContext
  WriteRegStr HKCU "Software\Classes\Directory\shell\Forge" "" "Open with Forge"
  WriteRegStr HKCU "Software\Classes\Directory\shell\Forge" "Icon" "$INSTDIR\${APPEXE}"
  WriteRegStr HKCU "Software\Classes\Directory\shell\Forge\command" "" '"$INSTDIR\${APPEXE}" "%V"'
  WriteRegStr HKCU "Software\Classes\Directory\Background\shell\Forge" "" "Open with Forge"
  WriteRegStr HKCU "Software\Classes\Directory\Background\shell\Forge" "Icon" "$INSTDIR\${APPEXE}"
  WriteRegStr HKCU "Software\Classes\Directory\Background\shell\Forge\command" "" '"$INSTDIR\${APPEXE}" "%V"'
SectionEnd

Section "Uninstall"
  !insertmacro CloseForge
  Delete "$SMPROGRAMS\Forge.lnk"
  Delete "$DESKTOP\Forge.lnk"
  DeleteRegKey HKCU "Software\Classes\Directory\shell\Forge"
  DeleteRegKey HKCU "Software\Classes\Directory\Background\shell\Forge"
  DeleteRegKey HKCU "${UNINSTKEY}"
  DeleteRegKey HKCU "Software\Forge"
  RMDir /r "$INSTDIR"
  ; Settings, saved sessions and terminal history in %APPDATA%\Forge are kept, in case Forge is reinstalled
SectionEnd
