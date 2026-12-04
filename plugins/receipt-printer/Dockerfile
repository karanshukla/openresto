FROM golang:1.24-alpine AS build
WORKDIR /src
COPY go.mod ./
COPY *.go ./
RUN CGO_ENABLED=0 go build -trimpath -o /out/openresto-print-agent .

FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata \
    && adduser -D -H -u 10001 agent \
    && mkdir -p /var/lib/openresto-print-agent \
    && chown agent:agent /var/lib/openresto-print-agent
COPY --from=build /out/openresto-print-agent /usr/local/bin/openresto-print-agent
USER agent
ENTRYPOINT ["/usr/local/bin/openresto-print-agent"]
CMD ["/etc/openresto-print-agent/config.json"]
