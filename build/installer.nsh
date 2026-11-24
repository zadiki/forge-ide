; Forge: "Open with Forge" when right-clicking a folder, or the empty space inside one, in File Explorer
!macro customInstall
  WriteRegStr HKCU "Software\Classes\Directory\shell\Forge" "" "Open with Forge"
  WriteRegStr HKCU "Software\Classes\Directory\shell\Forge" "Icon" "$INSTDIR\Forge.exe"
  WriteRegStr HKCU "Software\Classes\Directory\shell\Forge\command" "" '"$INSTDIR\Forge.exe" "%V"'
  WriteRegStr HKCU "Software\Classes\Directory\Background\shell\Forge" "" "Open with Forge"
  WriteRegStr HKCU "Software\Classes\Directory\Background\shell\Forge" "Icon" "$INSTDIR\Forge.exe"
  WriteRegStr HKCU "Software\Classes\Directory\Background\shell\Forge\command" "" '"$INSTDIR\Forge.exe" "%V"'
!macroend
!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\Directory\shell\Forge"
  DeleteRegKey HKCU "Software\Classes\Directory\Background\shell\Forge"
!macroend
