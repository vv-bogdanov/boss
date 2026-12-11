FROM ubuntu@sha256:a8417def3fc37c2d8cf513fe69ef871d415a45a27847779fae461c5047710edd
RUN apt-get update && apt-get install -y --no-install-recommends \
    squashfs-tools python3 python3-yaml ca-certificates rsync \
    && rm -rf /var/lib/apt/lists/*
