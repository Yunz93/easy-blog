import json
import os
import re
import tempfile
import unittest
from html.parser import HTMLParser
from pathlib import Path

from blog_builder.builder import BlogBuilder
from blog_builder.content import ContentProcessor
from blog_builder.security import sanitize_html


class Elements(HTMLParser):
    def __init__(self, content):
        super().__init__()
        self.elements = []
        self.feed(content)

    def handle_starttag(self, tag, attrs):
        self.elements.append((tag, dict(attrs)))


class PublishedHtmlSecurityTests(unittest.TestCase):
    def test_executable_markup_and_obfuscated_links_are_removed(self):
        payload = '''
        <script>window.bad=1</script><style>body{display:none}</style>
        <img src="/photo.png" onerror="window.bad=2">
        <svg onload="window.bad=3"><script>window.bad=4</script></svg>
        <math><mtext><img src=x onerror="window.bad=5"></mtext></math>
        <object data="/payload.svg"></object><embed src="/payload.svg">
        <base href="https://attacker.invalid/">
        <form action="https://attacker.invalid"><input name="password"></form>
        <a href="java&#x73;cript:alert(1)">one</a>
        <a href="java&#10;script:alert(2)">two</a>
        <a href="data:text/html,payload">three</a>
        <div id="searchInput" style="position:fixed;top:0;width:300px">text</div>
        '''
        clean = sanitize_html(payload)
        elements = Elements(clean).elements
        prohibited = {"script", "style", "svg", "math", "object", "embed", "base", "form", "input"}
        for tag, attrs in elements:
            self.assertNotIn(tag, prohibited)
            self.assertFalse(any(key.lower().startswith("on") for key in attrs))
            self.assertNotIn(attrs.get("id"), {"searchInput"})
            self.assertNotIn("position", attrs.get("style", ""))
            self.assertNotIn("javascript", attrs.get("href", "").lower())
            self.assertFalse(attrs.get("href", "").startswith("data:"))
        self.assertNotIn("window.bad", clean)
        self.assertIn('src="/photo.png"', clean)
        self.assertIn('width:300px', clean)

    def test_safe_rich_content_and_code_examples_are_preserved(self):
        clean = sanitize_html('''
        <h2 id="section">Heading</h2><details open><summary>More</summary><p>Text</p></details>
        <table><thead><tr><th>Title</th></tr></thead><tbody><tr><td>Value</td></tr></tbody></table>
        <pre><code class="language-html">&lt;script&gt;example&lt;/script&gt;</code></pre>
        <img src="https://images.example/photo.png" alt="photo" width="300" style="width:300px;max-width:100%">
        <video controls playsinline><source src="https://media.example/movie.mp4" type="video/mp4"></video>
        <a href="https://example.com" target="_blank">Link</a>
        ''')
        for marker in ['id="section"', '<details open', '<table>', '<th>Title</th>',
                       'language-html', '&lt;script&gt;example&lt;/script&gt;', 'width="300"',
                       '<video controls', 'type="video/mp4"', 'rel="noopener noreferrer"']:
            self.assertIn(marker, clean)

    def test_only_trusted_https_video_iframes_are_embedded(self):
        allowed = ["https://www.youtube.com/embed/abc", "https://www.youtube-nocookie.com/embed/abc",
                   "https://player.bilibili.com/player.html?bvid=BV123"]
        rejected = ["https://attacker.invalid/embed/abc", "https://www.youtube.com.attacker.invalid/embed/abc",
                    "https://attacker@www.youtube.com/embed/abc", "http://www.youtube.com/embed/abc",
                    "https://www.youtube.com/watch?v=abc", "https://player.bilibili.com/player.html.evil",
                    "//www.youtube.com/embed/abc", "javascript:alert(1)"]
        for url in allowed + rejected:
            with self.subTest(url=url):
                clean = sanitize_html(f'<iframe src="{url}" srcdoc="&lt;script&gt;bad&lt;/script&gt;" onload="bad()"></iframe>')
                iframe = next(attrs for tag, attrs in Elements(clean).elements if tag == "iframe")
                self.assertEqual(iframe.get("src"), url if url in allowed else None)
                self.assertNotIn("srcdoc", iframe)
                self.assertNotIn("onload", iframe)

    def test_post_body_and_toc_are_cleaned_after_markdown_rendering(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "post.md"
            path.write_text('''---
title: Audit
---

## Heading <img src="/image.png" onerror="bad()">

<script>window.postAttack = 1</script>

<p class="custom-html">Safe text</p>
''')
            post = ContentProcessor().parse_markdown(path)
        for field in ("content", "toc"):
            self.assertNotIn("onerror", post[field])
            self.assertNotIn("<script", post[field])
        self.assertIn('class="custom-html"', post["content"])

    def test_about_markdown_uses_the_same_html_boundary(self):
        with tempfile.TemporaryDirectory() as temp:
            old_cwd = os.getcwd()
            try:
                os.chdir(temp)
                Path("about.md").write_text('<script>window.aboutAttack=1</script><p><strong>Safe</strong></p>')
                clean = BlogBuilder().render_about_content()
            finally:
                os.chdir(old_cwd)
        self.assertNotIn("<script", clean)
        self.assertIn("<strong>Safe</strong>", clean)


class DeploymentSecurityTests(unittest.TestCase):
    def test_blog_shell_uses_external_scripts_and_data_for_build_version(self):
        builder = BlogBuilder()
        page = builder.env.get_template("base.html").render(
            config={"title": "Test", "url": "https://example.com", "description": "", "footer": ""},
            build_version="audit123",
        )
        elements = Elements(page).elements
        scripts = [attrs for tag, attrs in elements if tag == "script"]
        self.assertTrue(scripts)
        self.assertTrue(all(attrs.get("src") for attrs in scripts))
        self.assertTrue(any("theme-init.js" in attrs["src"] for attrs in scripts))
        body = next(attrs for tag, attrs in elements if tag == "body")
        self.assertEqual(body["data-build-version"], "audit123")

    def test_static_html_revalidates_while_versioned_assets_are_immutable(self):
        config = json.loads((Path(__file__).resolve().parents[1] / "vercel.json").read_text())

        def policies(path):
            return [
                route["headers"]["Cache-Control"] for route in config["routes"]
                if "Cache-Control" in route.get("headers", {}) and re.fullmatch(route["src"], path)
            ]

        self.assertEqual(policies("/static/info.html"), ["public, max-age=0, must-revalidate"])
        self.assertEqual(policies("/static/js/app.js"), ["public, max-age=31536000, immutable"])

    def test_script_policy_disallows_inline_execution_and_limits_embedding(self):
        root = Path(__file__).resolve().parents[1]
        config = json.loads((root / "vercel.json").read_text())
        policy = next(route["headers"]["Content-Security-Policy"] for route in config["routes"]
                      if "Content-Security-Policy" in route.get("headers", {}))
        directives = {parts[0]: parts[1:] for item in policy.split(";") if (parts := item.split())}
        self.assertNotIn("'unsafe-inline'", directives["script-src"])
        self.assertNotIn("'unsafe-eval'", directives["script-src"])
        for directive in ["script-src-attr", "object-src", "base-uri", "frame-ancestors"]:
            self.assertEqual(directives[directive], ["'none'"])
        self.assertIn("https://giscus.app", directives["script-src"])
        self.assertIn("https://www.youtube.com", directives["frame-src"])

    def test_all_build_dependencies_have_matching_pins_and_hashes(self):
        root = Path(__file__).resolve().parents[1]
        requirements = (root / "build-requirements.txt").read_text()
        lock = (root / "build-requirements.lock.txt").read_text()
        pattern = r"^([A-Za-z][A-Za-z0-9_-]*)==([^\s\\]+)"
        self.assertEqual(dict(re.findall(pattern, requirements, re.M)), dict(re.findall(pattern, lock, re.M)))
        for block in lock.split("\n\n"):
            if re.search(pattern, block, re.M):
                self.assertRegex(block, r"--hash=sha256:[0-9a-f]{64}")
        self.assertIn("--require-hashes", (root / "build.sh").read_text())
