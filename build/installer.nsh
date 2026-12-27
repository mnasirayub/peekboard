; Extra steps for the uninstaller: stop the app starting with Windows.
; The value name matches LOGIN_NAME in src/main/main.js.
!macro customUnInstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Peekboard"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Peekboard"
!macroend
