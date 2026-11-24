#!/bin/bash
if [ "$1" = "remove" ] || [ "$1" = "purge" ] || [ -z "$1" ]; then
    if [ -f /etc/apparmor.d/forge ]; then
        hash apparmor_parser 2>/dev/null && apparmor_parser --remove /etc/apparmor.d/forge >/dev/null 2>&1 || true
        rm -f /etc/apparmor.d/forge
    fi
    if type update-alternatives >/dev/null 2>&1; then
        update-alternatives --remove 'forge' '/opt/Forge/forge' 2>/dev/null || true
    fi
    rm -f '/usr/bin/forge'
fi
exit 0
