#!/bin/bash
# Runs once as root when the server is created (Lightsail launch script).
set -eux

# 1 GB of memory is tight while building the web app
fallocate -l 2G /swapfile
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y docker.io docker-compose-v2 docker-buildx unattended-upgrades
systemctl enable --now docker unattended-upgrades
usermod -aG docker ubuntu

touch /var/lib/vocab-coach-ready
