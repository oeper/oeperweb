# The desktop image for hosts that wall each desktop off in a container (Linux + Docker). Build once on the host:
#   docker build -t oeper-desktop:1 .
FROM debian:stable-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      tigervnc-standalone-server xfce4 xfce4-terminal dbus dbus-x11 fonts-noto-core fonts-noto-cjk adwaita-icon-theme librsvg2-common \
      mousepad ristretto thunar firefox-esr ca-certificates curl git nano tzdata \
 && rm -rf /var/lib/apt/lists/*
COPY desktop.sh /usr/local/bin/desktop.sh
RUN chmod 755 /usr/local/bin/desktop.sh && mkdir -p /home/cloud /run/oc && chmod 1777 /tmp
ENV HOME=/home/cloud LANG=C.UTF-8
USER 1000:1000
WORKDIR /home/cloud
CMD ["/usr/local/bin/desktop.sh"]
