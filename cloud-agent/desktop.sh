#!/bin/sh
# Inside the container: a VNC display on a unix socket in /run/oc (shared with the host agent), then XFCE.
set -e
export XDG_RUNTIME_DIR=/tmp/run
mkdir -p -m 700 "$XDG_RUNTIME_DIR"
rm -f /run/oc/vnc.sock /tmp/.X1-lock
Xvnc :1 -rfbunixpath /run/oc/vnc.sock -rfbport -1 -SecurityTypes None -geometry "${GEOMETRY:-1280x720}" -depth 24 -nolisten tcp -AlwaysShared &
export DISPLAY=:1
i=0
while [ ! -S /run/oc/vnc.sock ] && [ $i -lt 100 ]; do sleep 0.1; i=$((i + 1)); done
exec dbus-run-session startxfce4
