# Gauze in a container: one static binary on an empty image.
#
# Build the binaries first (packaging/build-all.sh puts them in dist/), then:
#   docker build -t gauze .                                  (this machine's architecture)
#   docker buildx build --platform linux/amd64,linux/arm64 -t gauze .
#
# Run (host networking lets Gauze see each device's own address, which per-device profiles need;
# with port mapping every query looks like it came from the Docker bridge):
#   docker run -d --name gauze --network host -v gauze-data:/data --restart unless-stopped gauze
#
# The first stage only picks the right binary and the CA roots Gauze uses to check its
# encrypted upstreams (DNS-over-TLS / HTTPS); nothing from it runs in the final image.
FROM alpine:3.25 AS pick
ARG TARGETARCH
RUN apk add --no-cache ca-certificates
COPY dist/gauze-linux-x86_64 dist/gauze-linux-arm64 /dist/
RUN case "$TARGETARCH" in \
        amd64) cp /dist/gauze-linux-x86_64 /gauze ;; \
        arm64) cp /dist/gauze-linux-arm64 /gauze ;; \
        *) echo "no Gauze build for $TARGETARCH" >&2; exit 1 ;; \
    esac && chmod 0755 /gauze && mkdir -m 0750 /data

FROM scratch
COPY --from=pick /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=pick /gauze /gauze
COPY --from=pick /data /data
VOLUME /data
EXPOSE 53/udp 53/tcp 80/tcp
ENTRYPOINT ["/gauze"]
CMD ["run", "--data", "/data", "--dns", "0.0.0.0:53", "--web", "0.0.0.0:80"]
