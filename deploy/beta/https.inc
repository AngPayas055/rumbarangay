# Append after the dedicated certificate and tester password file are verified.
map $http_upgrade $beta_connection {
    default upgrade;
    '' close;
}
map $uri $beta_target {
    default beta-web:3000;
    ~^/(account/|matchmake/|rooms$|health$|version$) beta-rooms:2567;
}
server {
    listen 443 ssl;
    server_name beta.rumbarangay.com;
    ssl_certificate /etc/letsencrypt/live/rumbarangay-beta/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/rumbarangay-beta/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_session_tickets off;
    access_log off;
    error_log /dev/stderr crit;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy no-referrer always;
    add_header X-Robots-Tag "noindex, nofollow" always;
    add_header Permissions-Policy "accelerometer=(self), gyroscope=(self), magnetometer=(self)" always;
    auth_basic "RUMBARANGAY BETA";
    auth_basic_user_file /etc/letsencrypt/rum-beta.htpasswd;
    resolver 127.0.0.11 valid=5s ipv6=off;
    resolver_timeout 3s;
    location / {
        set $beta_upstream $beta_target;
        if ($http_upgrade ~* ^websocket$) { set $beta_upstream beta-rooms:2567; }
        proxy_pass http://$beta_upstream;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Authorization "";
        proxy_set_header Proxy-Authorization "";
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $beta_connection;
        proxy_connect_timeout 5s;
        proxy_read_timeout 90s;
        proxy_send_timeout 90s;
        proxy_buffering off;
    }
}
