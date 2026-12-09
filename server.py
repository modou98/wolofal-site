import http.server
import socketserver
import json
import urllib.parse
import os
import re
import sys
from build_data import build

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8085

# Mot de passe protégeant les endpoints d'écriture (/api/*).
# Stocké dans admin_password.txt (gitignoré) ; généré au premier lancement.
PASSWORD_FILE = 'admin_password.txt'

def load_admin_password():
    if os.path.exists(PASSWORD_FILE):
        with open(PASSWORD_FILE, 'r', encoding='utf-8') as f:
            pw = f.read().strip()
        if pw:
            return pw
    import secrets
    pw = secrets.token_urlsafe(9)
    with open(PASSWORD_FILE, 'w', encoding='utf-8') as f:
        f.write(pw + '\n')
    return pw

ADMIN_PASSWORD = load_admin_password()

def slugify(text):
    text = text.lower()
    text = re.sub(r'[^\w\s-]', '', text)
    return re.sub(r'[-\s]+', '_', text).strip('_')

POEMES_ROOT = os.path.abspath(os.path.join("data", "poemes"))

def resolve_poem_path(author_folder, poem_id):
    """Résout un chemin de fichier .md à partir d'un dossier auteur et d'un id de poème,
    en rejetant toute tentative de sortir de data/poemes (path traversal)."""
    if not re.fullmatch(r'[\w-]+', author_folder or ''):
        raise Exception("Dossier auteur invalide.")
    if not re.fullmatch(r'[\w-]+', poem_id or ''):
        raise Exception("ID de poème invalide.")

    with open('data/auteurs.json', 'r', encoding='utf-8') as f:
        authors = json.load(f)
    known_folders = {a.get('folder') for a in authors}
    if author_folder not in known_folders:
        raise Exception("Dossier auteur inconnu.")

    filepath = os.path.join("data", "poemes", author_folder, f"{poem_id}.md")
    abs_filepath = os.path.abspath(filepath)
    if os.path.commonpath([abs_filepath, POEMES_ROOT]) != POEMES_ROOT:
        raise Exception("Chemin de fichier invalide.")
    return filepath

MANUSCRIPTS_PATH = os.path.join("data", "manuscripts.json")

def load_manuscripts():
    if not os.path.exists(MANUSCRIPTS_PATH):
        return []
    with open(MANUSCRIPTS_PATH, 'r', encoding='utf-8') as f:
        return json.load(f)

def save_manuscripts(manuscripts):
    with open(MANUSCRIPTS_PATH, 'w', encoding='utf-8') as f:
        json.dump(manuscripts, f, ensure_ascii=False, indent=4)

def cascade_manuscript_url_update(old_url, new_url):
    """Quand l'URL d'un manuscrit du catalogue change (ex. fichier local
    -> lien R2), met à jour tous les poèmes dont le champ Manuscript
    pointait vers l'ancienne URL, pour ne pas avoir à les re-sélectionner
    un par un dans l'admin."""
    if not old_url or old_url == new_url:
        return 0
    updated = 0
    for root, _dirs, files in os.walk(POEMES_ROOT):
        for fn in files:
            if not fn.endswith('.md'):
                continue
            path = os.path.join(root, fn)
            with open(path, 'r', encoding='utf-8') as f:
                content = f.read()
            m = re.search(r'^Manuscript:\s*(.*)$', content, re.M)
            if m and m.group(1).strip() == old_url:
                new_content = re.sub(r'^Manuscript:.*$', f'Manuscript: {new_url}', content, count=1, flags=re.M)
                with open(path, 'w', encoding='utf-8') as f:
                    f.write(new_content)
                updated += 1
    return updated

def update_poem_metadata(filepath, themes, audio, manuscript=None):
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()

    parts = content.split('---', 1)
    if len(parts) < 2:
        raise Exception("Format de fichier invalide (pas de '---')")

    header = parts[0]
    body = parts[1]

    header_lines = header.split('\n')
    new_header_lines = []

    theme_updated = False
    audio_updated = False
    manuscript_updated = False
    manuscript_provided = manuscript is not None

    themes_str = " | ".join(themes) if themes else ""

    for line in header_lines:
        if ':' in line:
            key, val = line.split(':', 1)
            key_stripped = key.strip().lower()
            if key_stripped == 'theme' or key_stripped == 'themes':
                if themes_str:
                    new_header_lines.append(f"Theme: {themes_str}")
                theme_updated = True
            elif key_stripped == 'audio':
                if audio:
                    new_header_lines.append(f"Audio: {audio}")
                audio_updated = True
            elif key_stripped == 'manuscript':
                if manuscript_provided:
                    if manuscript:
                        new_header_lines.append(f"Manuscript: {manuscript}")
                    manuscript_updated = True
                else:
                    new_header_lines.append(line.rstrip())
            elif key_stripped == 'themereview':
                # L'admin a relu/validé ce poème depuis le dashboard : on lève le signalement.
                pass
            else:
                new_header_lines.append(line.rstrip())
        else:
            if line.strip():
                new_header_lines.append(line.rstrip())

    if not theme_updated and themes_str:
        new_header_lines.append(f"Theme: {themes_str}")
    if not audio_updated and audio:
        new_header_lines.append(f"Audio: {audio}")
    if not manuscript_updated and manuscript_provided and manuscript:
        new_header_lines.append(f"Manuscript: {manuscript}")

    new_header = "\n".join(new_header_lines).strip()
    
    with open(filepath, 'w', encoding='utf-8') as f:
        f.write(new_header + "\n---\n" + body.strip() + "\n")

_REDIRECT_CACHE = {'mtime': None, 'rules': {}}

def load_redirect_rules():
    """Regles de rewrite 200 non-wildcard de _redirects (comme Netlify) : chemin -> fichier.
    Relu seulement si _redirects change (build_data.py le regenere)."""
    try:
        mtime = os.path.getmtime('_redirects')
    except OSError:
        return {}
    if _REDIRECT_CACHE['mtime'] != mtime:
        rules = {}
        with open('_redirects', 'r', encoding='utf-8') as f:
            for line in f:
                parts = line.split()
                if len(parts) >= 3 and not line.lstrip().startswith('#') and parts[2] in ('200', '200!') and '*' not in parts[0]:
                    rules[parts[0]] = parts[1]
                    rules[urllib.parse.unquote(parts[0])] = parts[1]
        _REDIRECT_CACHE.update(mtime=mtime, rules=rules)
    return _REDIRECT_CACHE['rules']

class CustomHandler(http.server.SimpleHTTPRequestHandler):
    def _apply_rewrites(self):
        """Reproduit en local le comportement de Netlify : pages pre-rendues (_pre/) a
        l'URL propre, puis repli sur index.html pour les chemins sans extension (SPA)."""
        parts = urllib.parse.urlsplit(self.path)
        path = parts.path
        if path.startswith('/api/') or (path != '/' and '.' in os.path.basename(path)):
            return
        rules = load_redirect_rules()
        target = rules.get(path) or rules.get(urllib.parse.unquote(path)) or rules.get(path.rstrip('/'))
        if not target and path != '/' and not os.path.isdir('.' + urllib.parse.unquote(path)):
            target = '/index.html'
        if target:
            self.path = target + (('?' + parts.query) if parts.query else '')

    def do_GET(self):
        self._apply_rewrites()
        super().do_GET()

    def do_HEAD(self):
        self._apply_rewrites()
        super().do_HEAD()

    def end_headers(self):
        # Les médias (images, PDF, MP3) changent rarement : on laisse le
        # navigateur les garder un jour. Le reste (HTML/JS/JSON) reste
        # non-cachable pour que les publications soient visibles aussitôt.
        if self.path.startswith('/assets/'):
            self.send_header('Cache-Control', 'public, max-age=86400')
        else:
            self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
            self.send_header('Pragma', 'no-cache')
            self.send_header('Expires', '0')
        super().end_headers()

    def do_POST(self):
        if self.headers.get('X-Admin-Token', '') != ADMIN_PASSWORD:
            self.send_response(401)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({"status": "error", "message": "Mot de passe admin invalide."}).encode('utf-8'))
            return

        if self.path == '/api/save':
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            
            try:
                data = json.loads(post_data.decode('utf-8'))
                
                author_id = data.get('authorId', '0')
                title = data.get('title', 'Sans Titre')
                excerpt = data.get('excerpt', '')
                
                themes = data.get('themes', [])
                if not themes:
                    single_theme = data.get('theme', '')
                    if single_theme:
                        themes = [single_theme]
                themes_str = " | ".join(themes) if themes else ""
                
                stanza_size = data.get('stanzaSize', '2')
                audio = data.get('audio', '')
                manuscript = data.get('manuscript', '')
                content = data.get('content', '')
                
                if not excerpt:
                    first_lines = [line.strip() for line in content.split('\n') if line.strip() and not line.strip().startswith('##')]
                    excerpt = first_lines[0] if first_lines else title
                
                # Lire auteurs.json pour trouver le dossier
                with open('data/auteurs.json', 'r', encoding='utf-8') as f:
                    authors = json.load(f)
                
                folder = ""
                for a in authors:
                    if str(a.get('id')) == str(author_id):
                        folder = a.get('folder', '')
                        break
                
                if not folder:
                    raise Exception(f"Auteur ID {author_id} non trouvé ou pas de dossier configuré.")
                
                slug = slugify(title)
                filename = f"{slug}.md"
                filepath = os.path.join("data", "poemes", folder, filename)
                
                # Créer le dossier s'il n'existe pas
                os.makedirs(os.path.dirname(filepath), exist_ok=True)
                
                # Write MD file
                with open(filepath, 'w', encoding='utf-8') as f:
                    f.write(f"Title: {title}\n")
                    f.write(f"Excerpt: {excerpt}\n")
                    if themes_str:
                        f.write(f"Theme: {themes_str}\n")
                    if stanza_size and str(stanza_size) != '2':
                        f.write(f"StanzaSize: {stanza_size}\n")
                    if audio:
                        f.write(f"Audio: {audio}\n")
                    if manuscript:
                        f.write(f"Manuscript: {manuscript}\n")
                    f.write("---\n")
                    f.write(content)
                
                # Run build script
                build()
                
                self.send_response(200)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"status": "success", "file": filename}).encode('utf-8'))
                
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"status": "error", "message": str(e)}).encode('utf-8'))
        elif self.path == '/api/update_metadata':
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            
            try:
                data = json.loads(post_data.decode('utf-8'))
                author_folder = data.get('authorFolder', '')
                poem_id = data.get('poemId', '')
                
                themes = data.get('themes', [])
                if not themes:
                    single_theme = data.get('theme', '')
                    if single_theme:
                        themes = [single_theme]
                
                audio = data.get('audio', '')
                manuscript = data.get('manuscript', None)

                if not author_folder or not poem_id:
                    raise Exception("Auteur ou ID de poème manquant.")

                filepath = resolve_poem_path(author_folder, poem_id)
                if not os.path.exists(filepath):
                    raise Exception("Poème introuvable.")

                update_poem_metadata(filepath, themes, audio, manuscript)
                
                # Run build script
                build()
                
                self.send_response(200)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"status": "success"}).encode('utf-8'))
                
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"status": "error", "message": str(e)}).encode('utf-8'))
        elif self.path == '/api/save_manuscript':
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)

            try:
                data = json.loads(post_data.decode('utf-8'))
                title = data.get('title', '').strip()
                author_id = data.get('authorId')
                manuscript_type = data.get('type', '')
                url = data.get('url', '').strip()

                if not title or not author_id or manuscript_type not in ('ajami', 'transcrit') or not url:
                    raise Exception("Titre, auteur, type et lien sont obligatoires.")

                with open('data/auteurs.json', 'r', encoding='utf-8') as f:
                    authors = json.load(f)
                if not any(a.get('id') == author_id for a in authors):
                    raise Exception("Auteur inconnu.")

                manuscripts = load_manuscripts()
                base_id = slugify(title) + '_' + manuscript_type
                new_id = base_id
                n = 2
                existing_ids = {m['id'] for m in manuscripts}
                while new_id in existing_ids:
                    new_id = f"{base_id}_{n}"
                    n += 1

                manuscripts.append({
                    "id": new_id,
                    "title": title,
                    "authorId": author_id,
                    "type": manuscript_type,
                    "url": url
                })
                save_manuscripts(manuscripts)
                build()

                self.send_response(200)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"status": "success", "manuscripts": manuscripts}).encode('utf-8'))

            except Exception as e:
                self.send_response(500)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"status": "error", "message": str(e)}).encode('utf-8'))
        elif self.path == '/api/update_manuscript':
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)

            try:
                data = json.loads(post_data.decode('utf-8'))
                manuscript_id = data.get('id', '')
                author_id = data.get('authorId')
                manuscript_type = data.get('type', '')
                url = data.get('url', '').strip()

                if not manuscript_id or not author_id or manuscript_type not in ('ajami', 'transcrit') or not url:
                    raise Exception("Identifiant, auteur, type et lien sont obligatoires.")

                manuscripts = load_manuscripts()
                target = next((m for m in manuscripts if m['id'] == manuscript_id), None)
                if not target:
                    raise Exception("Manuscrit introuvable.")

                old_url = target['url']
                target['authorId'] = author_id
                target['type'] = manuscript_type
                target['url'] = url
                save_manuscripts(manuscripts)
                poems_updated = cascade_manuscript_url_update(old_url, url)
                build()

                self.send_response(200)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"status": "success", "manuscripts": manuscripts, "poemsUpdated": poems_updated}).encode('utf-8'))

            except Exception as e:
                self.send_response(500)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"status": "error", "message": str(e)}).encode('utf-8'))
        elif self.path == '/api/delete_manuscript':
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)

            try:
                data = json.loads(post_data.decode('utf-8'))
                manuscript_id = data.get('id', '')
                if not manuscript_id:
                    raise Exception("Identifiant manquant.")

                manuscripts = load_manuscripts()
                new_manuscripts = [m for m in manuscripts if m['id'] != manuscript_id]
                if len(new_manuscripts) == len(manuscripts):
                    raise Exception("Manuscrit introuvable.")

                save_manuscripts(new_manuscripts)
                build()

                self.send_response(200)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"status": "success", "manuscripts": new_manuscripts}).encode('utf-8'))

            except Exception as e:
                self.send_response(500)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"status": "error", "message": str(e)}).encode('utf-8'))
        else:
            self.send_response(404)
            self.end_headers()

class ThreadingHTTPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True

with ThreadingHTTPServer(("127.0.0.1", PORT), CustomHandler) as httpd:
    print(f"Serveur actif sur le port {PORT}.")
    print(f"Accédez au site : http://localhost:{PORT}/")
    print(f"Accédez au dashboard : http://localhost:{PORT}/admin.html")
    print(f"Mot de passe admin (fichier {PASSWORD_FILE}) : {ADMIN_PASSWORD}")
    httpd.serve_forever()
