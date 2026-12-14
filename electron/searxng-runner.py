import hmac
import os
import secrets
import sys
import threading


def _configure_paths() -> str:
    site_packages = os.environ.get('SEARXNG_SITE_PACKAGES', '').strip()
    searxng_src = os.environ.get('SEARXNG_SRC', '').strip()

    for entry in (site_packages, searxng_src):
        if entry and os.path.isdir(entry) and entry not in sys.path:
            sys.path.insert(0, entry)

    if searxng_src:
        searx_pkg_dir = os.path.join(searxng_src, 'searx')
        if os.path.isdir(searx_pkg_dir):
            os.chdir(searx_pkg_dir)
            return searx_pkg_dir
    return os.getcwd()


def _watch_parent_stdin() -> None:
    try:
        while True:
            chunk = sys.stdin.buffer.read(1)
            if not chunk:
                break
    except Exception:
        pass
    os._exit(0)


def main() -> None:
    _configure_paths()

    bind_host = os.environ.get('SEARXNG_BIND', '127.0.0.1').strip() or '127.0.0.1'
    port = int(os.environ.get('SEARXNG_PORT', '8080'))

    if not os.environ.get('SEARXNG_SECRET'):
        os.environ['SEARXNG_SECRET'] = secrets.token_hex(32)
    if not os.environ.get('SEARXNG_CONTACT_URL'):
        os.environ['SEARXNG_CONTACT_URL'] = (
            'https://github.com/akowynia/vane-community'
        )

    if os.environ.get('VANE_WATCH_STDIN') == '1':
        watcher = threading.Thread(target=_watch_parent_stdin, daemon=True)
        watcher.start()

    from searx import settings as searx_settings

    if isinstance(searx_settings, dict):
        general_cfg = searx_settings.setdefault('general', {})
        if isinstance(general_cfg, dict) and not general_cfg.get('contact_url'):
            general_cfg['contact_url'] = os.environ['SEARXNG_CONTACT_URL']

    secret = os.environ.get('SEARXNG_SECRET', '').strip()
    if secret and isinstance(searx_settings, dict):
        server_cfg = searx_settings.setdefault('server', {})
        if isinstance(server_cfg, dict):
            current_secret = str(server_cfg.get('secret_key', '') or '')
            if (
                not current_secret
                or current_secret == 'ultrasecretkey'
                or hmac.compare_digest(
                    current_secret,
                    'a2fb23f1b02e6ee83875b09826990de0f6bd908b6638e8c10277d415f6ab852b',
                )
            ):
                server_cfg['secret_key'] = secret

    from searx.webapp import app as searx_app

    from waitress import serve

    print(f'[SearXNG Desktop] Listening on http://{bind_host}:{port}', flush=True)
    serve(
        searx_app,
        host=bind_host,
        port=port,
        threads=8,
        channel_timeout=30,
        ident='searxng',
    )


if __name__ == '__main__':
    main()
