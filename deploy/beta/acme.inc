# Append only after approval to the host's existing common.inc (HTTP phase).
server {
    listen 80;
    server_name beta.rumbarangay.com;
    access_log off;
    location ^~ /.well-known/acme-challenge/ { root /var/www/acme; }
    location / { return 308 https://beta.rumbarangay.com$request_uri; }
}
