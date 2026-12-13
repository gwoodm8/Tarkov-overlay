; Extra installer steps for electron-builder's NSIS installer.

; Ask once whether to put a shortcut on the desktop (not asked again on
; updates; a silent install says yes).
!macro customInstall
  ${ifNot} ${isUpdated}
    MessageBox MB_YESNO|MB_ICONQUESTION "Add a Tarkov Keep Overlay shortcut to your desktop?" /SD IDYES IDNO +2
    CreateShortCut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
  ${endIf}
!macroend

; Remove that shortcut when the app is uninstalled (not when it is updated).
; Your progress and settings in %APPDATA%\tarkov-keep-overlay are kept.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
  ${endIf}
!macroend
