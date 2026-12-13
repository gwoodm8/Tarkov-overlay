; Extra installer steps for electron-builder's NSIS installer.

; Ask once whether to put a shortcut on the desktop (not asked again on
; updates; a silent install says yes).
!macro customInstall
  ${ifNot} ${isUpdated}
    MessageBox MB_YESNO|MB_ICONQUESTION "Add a Tarkov Keep Overlay shortcut to your desktop?" /SD IDYES IDNO +2
    CreateShortCut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
  ${endIf}
!macroend

; Uninstalling (but not updating) removes the desktop shortcut and the
; installed app's progress and settings in %APPDATA%\Tarkov Keep Overlay, so a
; later install starts clear. The folder used when running from source
; (%APPDATA%\tarkov-keep-overlay) is left alone.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
    SetShellVarContext current
    RMDir /r "$APPDATA\Tarkov Keep Overlay"
  ${endIf}
!macroend
