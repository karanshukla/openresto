FROM golang:1.24-alpine AS build
WORKDIR /src
COPY go.mod ./
COPY *.go ./
RUN CGO_ENABLED=0 go build -trimpath -o /out/openresto-pos-agent .

FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata \
    && adduser -D -H -u 10001 agent \
    && mkdir -p /var/lib/openresto-pos-agent \
    && chown agent:agent /var/lib/openresto-pos-agent
COPY --from=build /out/openresto-pos-agent /usr/local/bin/openresto-pos-agent
USER agent
ENTRYPOINT ["/usr/local/bin/openresto-pos-agent"]
CMD ["/etc/openresto-pos-agent/config.json"]
