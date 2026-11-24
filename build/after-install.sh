#!/bin/bash
# Forge post-install

if type update-alternatives >/dev/null 2>&1; then
    if [ -L '/usr/bin/forge' -a -e '/usr/bin/forge' -a "$(readlink '/usr/bin/forge')" != '/etc/alternatives/forge' ]; then
        rm -f '/usr/bin/forge'
    fi
    update-alternatives --install '/usr/bin/forge' 'forge' '/opt/Forge/forge' 100 || ln -sf '/opt/Forge/forge' '/usr/bin/forge'
else
    ln -sf '/opt/Forge/forge' '/usr/bin/forge'
fi

# Ubuntu 23.10+ restricts unprivileged user namespaces through AppArmor, which
# Electron's sandbox needs. Give Forge the same kind of profile VS Code / Chrome ship.
APPARMOR_PROFILE_SOURCE='/opt/Forge/resources/apparmor-profile'
APPARMOR_PROFILE_TARGET='/etc/apparmor.d/forge'
profile_installed=0
if [ -d /etc/apparmor.d ] && apparmor_status --enabled >/dev/null 2>&1 && [ -f /etc/apparmor.d/abi/4.0 ]; then
    cp -f "$APPARMOR_PROFILE_SOURCE" "$APPARMOR_PROFILE_TARGET"
    if hash apparmor_parser 2>/dev/null && apparmor_parser --replace --write-cache --skip-read-cache "$APPARMOR_PROFILE_TARGET"; then
        profile_installed=1
    else
        rm -f "$APPARMOR_PROFILE_TARGET"
    fi
fi

# Fall back to the setuid sandbox helper when namespaces can't be used
if [ "$profile_installed" = 1 ] && { [[ -L /proc/self/ns/user ]] && unshare --user true 2>/dev/null; }; then
    chmod 0755 '/opt/Forge/chrome-sandbox' || true
else
    chown root:root '/opt/Forge/chrome-sandbox' || true
    chmod 4755 '/opt/Forge/chrome-sandbox' || true
fi

if hash update-mime-database 2>/dev/null; then update-mime-database /usr/share/mime || true; fi
if hash update-desktop-database 2>/dev/null; then update-desktop-database /usr/share/applications || true; fi
if hash gtk-update-icon-cache 2>/dev/null; then gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor || true; fi
exit 0
