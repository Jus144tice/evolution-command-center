# Mutating Self-Replicating Process Simulator -- container image (spec section 3, 11).
FROM debian:bookworm-slim

# Perl runs the (mutable) organisms; Python runs the (immutable) supervisor.
# python3-psutil is optional but lets the supervisor report CPU/RAM to the
# command center's System Monitor.
RUN apt-get update \
 && apt-get install -y --no-install-recommends perl python3 python3-psutil \
 && rm -rf /var/lib/apt/lists/*

# Non-root user (spec section 11). The whole experiment runs as this account.
RUN groupadd -g 1000 evo \
 && useradd  -u 1000 -g 1000 -m -s /usr/sbin/nologin evo

# Immutable "app": supervisor + seed template + default config. Owned by root and,
# because the container is run with --read-only, it cannot be modified at runtime.
WORKDIR /app
COPY supervisor/ /app/supervisor/
COPY seed/       /app/seed/
COPY config.json /app/config.json
COPY config.smoke.json /app/config.smoke.json

# The single writable location at runtime (spec section 4, 11): a mounted volume.
RUN mkdir -p /experiment && chown -R evo:evo /experiment
VOLUME ["/experiment"]

ENV EVO_EXPERIMENT_DIR=/experiment \
    EVO_CONFIG=/app/config.json \
    EVO_SEED=/app/seed/organism.pl \
    EVO_PERL=perl \
    PYTHONDONTWRITEBYTECODE=1

USER evo
ENTRYPOINT ["python3", "/app/supervisor/supervisor.py"]
CMD ["init"]
