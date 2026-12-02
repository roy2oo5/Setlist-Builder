# The Bandbook API (cmd/server) for Fly.io (fly.toml). The stage relay is not
# in this image: it runs on the phone hosting the venue's hotspot, so it works
# without internet. Settings come from the environment (`fly secrets`), never
# a file.

FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
# A static binary: the runtime image has no C library.
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/bandbook-api ./cmd/server

# Distroless: the binary, CA certificates for TLS to MongoDB Atlas, no shell,
# and a non-root user.
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/bandbook-api /bandbook-api
EXPOSE 8080
USER nonroot:nonroot
ENTRYPOINT ["/bandbook-api"]
