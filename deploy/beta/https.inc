# Proposed session gate. Replace the previous beta TLS block only after approval.
# Preserve Origin on same-site form POSTs. Keep game URLs out of referrers.
map $uri $beta_referrer {
    default no-referrer;
    /beta/login same-origin;
    /beta/inbox same-origin;
}
map $http_cookie $player_cookie {
    default "";
    "~(?:^|;\s*)(__Host-rum_session=[A-Za-z0-9_-]{43})(?:;|$)" $1;
}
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
    add_header Referrer-Policy $beta_referrer always;
    add_header X-Robots-Tag "noindex, nofollow" always;
    add_header Permissions-Policy "accelerometer=(self), gyroscope=(self), magnetometer=(self)" always;
    set $beta_gate beta-gate:8080;
    resolver 127.0.0.11 valid=5s ipv6=off;
    resolver_timeout 3s;
    location = /_beta_check {
        internal;
        proxy_pass_request_body off;
        proxy_set_header Content-Length "";
        proxy_set_header Authorization "";
        proxy_pass http://$beta_gate/check;
    }
    location ^~ /beta/ {
        client_max_body_size 2k;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header Authorization "";
        proxy_pass http://$beta_gate;
    }
    location @beta_login {
        add_header X-Beta-Expired 1 always;
        add_header Cache-Control "no-store" always;
        if ($http_accept ~* text/html) { return 303 /beta/login; }
        return 401;
    }
    location / {
        auth_request /_beta_check;
        error_page 401 = @beta_login;
        set $beta_upstream $beta_target;
        if ($http_upgrade ~* ^websocket$) { set $beta_upstream beta-rooms:2567; }
        proxy_pass http://$beta_upstream;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Authorization "";
        proxy_set_header Cookie $player_cookie;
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
