"""Allowlisted HTML for published Markdown, including about-page content."""

from urllib.parse import urlsplit

import nh3


VIDEO_EMBED_PATHS = {
    "www.youtube.com": "/embed/",
    "www.youtube-nocookie.com": "/embed/",
    "player.bilibili.com": "/player.html",
}
RESERVED_IDS = {
    "mainNavLinks", "themeToggle", "searchModal", "searchInput",
    "searchClose", "searchResults",
}


def filter_attribute(tag, attribute, value):
    if attribute == "id" and value in RESERVED_IDS:
        return None
    if tag == "iframe" and attribute == "src":
        try:
            url = urlsplit(value)
            prefix = VIDEO_EMBED_PATHS.get(url.hostname)
            valid_path = bool(prefix) and (
                url.path.startswith(prefix) if prefix.endswith("/") else url.path == prefix
            )
            if (url.scheme != "https" or url.username or url.password
                    or url.port not in (None, 443) or not prefix
                    or not valid_path):
                return None
        except ValueError:
            return None
    return value


CLEANER = nh3.Cleaner(
    tags={
        "a", "abbr", "b", "blockquote", "br", "caption", "code", "col", "colgroup",
        "dd", "del", "details", "div", "dl", "dt", "em", "figcaption", "figure",
        "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i", "iframe", "img", "kbd",
        "li", "mark", "ol", "p", "pre", "s", "samp", "small", "source", "span",
        "strong", "sub", "summary", "sup", "table", "tbody", "td", "tfoot", "th",
        "thead", "tr", "u", "ul", "video", "wbr",
    },
    clean_content_tags={
        "script", "style", "svg", "math", "object", "embed", "template",
        "form", "input", "textarea", "select", "button", "base", "meta", "link",
    },
    attributes={
        "*": {"class", "id", "title", "lang", "dir", "style"},
        "a": {"href"},
        "img": {"src", "alt", "width", "height", "loading", "decoding"},
        "video": {"src", "poster", "width", "height", "controls", "playsinline", "preload", "muted", "loop"},
        "source": {"src", "type", "media"},
        "iframe": {"src", "title", "width", "height", "allow", "allowfullscreen", "loading", "referrerpolicy"},
        "details": {"open"},
        "ol": {"start", "reversed"},
        "li": {"value"},
        "td": {"colspan", "rowspan", "align"},
        "th": {"colspan", "rowspan", "align", "scope"},
        "col": {"span", "width"},
        "colgroup": {"span", "width"},
    },
    attribute_filter=filter_attribute,
    generic_attribute_prefixes={"aria-"},
    tag_attribute_values={"a": {"target": {"_blank", "_self"}}},
    set_tag_attribute_values={"iframe": {
        "loading": "lazy", "referrerpolicy": "strict-origin-when-cross-origin",
    }},
    url_schemes={"http", "https", "mailto", "tel"},
    filter_style_properties={"width", "height", "max-width", "max-height", "text-align"},
    link_rel="noopener noreferrer",
    strip_comments=True,
)


def sanitize_html(content):
    """Keep supported publishing markup while removing executable content."""
    return CLEANER.clean(content or "")
