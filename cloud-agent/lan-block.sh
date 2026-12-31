#!/bin/sh
# Stops container desktops from reaching your home network and the host itself (they keep the internet).
# Run as root on a Linux host BEFORE sharing it with other people, and again after a reboot.
set -e
docker network inspect oeper-cloud >/dev/null 2>&1 || docker network create oeper-cloud >/dev/null
SUBNET=$(docker network inspect oeper-cloud -f '{{(index .IPAM.Config 0).Subnet}}')
for TO in 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 169.254.0.0/16 100.64.0.0/10; do
  iptables -C DOCKER-USER -s "$SUBNET" -d "$TO" -j DROP 2>/dev/null || iptables -I DOCKER-USER -s "$SUBNET" -d "$TO" -j DROP
done
iptables -C INPUT -s "$SUBNET" -j DROP 2>/dev/null || iptables -I INPUT -s "$SUBNET" -j DROP
echo "Desktops in $SUBNET can no longer reach the home network or this host."
