# syntax=docker/dockerfile:1.7

FROM debian:bookworm-slim
ENV DEBIAN_FRONTEND=noninteractive
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt/lists,sharing=locked \
    rm -f /etc/apt/apt.conf.d/docker-clean && \
    apt-get update && apt-get install -y --no-install-recommends dovecot-core dovecot-imapd dovecot-pop3d dovecot-lmtpd dovecot-sieve dovecot-sqlite ssl-cert ca-certificates
COPY dovecot.conf /etc/dovecot/dovecot.conf
COPY lanqin-split-lmtp.conf /etc/dovecot/lanqin-split-lmtp.conf
COPY dovecot-sql.conf.ext /etc/dovecot/dovecot-sql.conf.ext
COPY lanqin-spam.sieve /etc/dovecot/lanqin-spam.sieve
RUN sievec /etc/dovecot/lanqin-spam.sieve
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh
EXPOSE 993 995 24 12345
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=6 \
  CMD doveadm service status >/dev/null 2>&1 || exit 1
CMD ["/entrypoint.sh"]

