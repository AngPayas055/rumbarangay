server_tokens off;
# Keep session IDs and reconnect tokens out of access logs.
log_format game '$remote_addr $host "$request_method $uri" $status $body_bytes_sent $request_time';
server {
    listen 127.0.0.1:8080;
    access_log off;
    location = /health { return 200 "ok"; }
}
server {
    listen 80 default_server;
    server_name _;
    access_log off;
    return 444;
}
