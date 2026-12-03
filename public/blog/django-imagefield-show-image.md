---
title: "Django ImageField: Show Image Previews in Admin & Forms"
slug: "django-imagefield-show-image"
date: "2015-03-30"
excerpt: "Display Django ImageField thumbnails and previews cleanly in Django admin changelists, detail forms, and custom widgets using format_html."
cover: "/blog/images/django-cover.jpg"
readTime: "5 min read"
category: "Django"
author: "Kishor Kumar Mahato"
status: "published"
featured: "false"
---

By default, Django's `ImageField` renders as a plain file link or upload input in the admin and forms. Showing actual image thumbnails in the changelist and edit form makes content management much easier for admins and editors.

> *Originally published in 2015 and updated for modern Django (`format_html`, `@admin.display`, and removing deprecated `allow_tags`).*

## 1. Custom Admin Widget for Edit Forms

To show an image preview right next to the file upload input, subclass `AdminFileWidget` and use `format_html` (which safely escapes interpolated values):

```python
# myapp/widgets.py
from django.contrib.admin.widgets import AdminFileWidget
from django.utils.html import format_html


class AdminImageWidget(AdminFileWidget):
    """
    Displays a clickable image thumbnail above the default file upload widget.
    """

    def render(self, name, value, attrs=None, renderer=None):
        widget_html = super().render(name, value, attrs, renderer)
        if value and hasattr(value, "url"):
            return format_html(
                '<div style="margin-bottom: 8px;">'
                '<a href="{0}" target="_blank" rel="noopener noreferrer">'
                '<img src="{0}" height="80" style="border-radius: 4px; object-fit: cover;" />'
                "</a></div>{1}",
                value.url,
                widget_html,
            )
        return widget_html
```

Apply it to all `ImageField`s in a `ModelAdmin` using `formfield_overrides`, or target a single field with `formfield_for_dbfield`:

```python
# myapp/admin.py
from django.contrib import admin
from django.db import models
from .models import Product
from .widgets import AdminImageWidget


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    formfield_overrides = {
        models.ImageField: {"widget": AdminImageWidget},
    }
```

If you only want the widget on one specific field:

```python
@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    def formfield_for_dbfield(self, db_field, request, **kwargs):
        if db_field.name == "image":
            kwargs["widget"] = AdminImageWidget
        return super().formfield_for_dbfield(db_field, request, **kwargs)
```

## 2. Show Image Thumbnails in Admin List View (`list_display`)

For the changelist table and `readonly_fields`, add a method on `ModelAdmin` decorated with `@admin.display` (Django 3.2+):

```python
from django.contrib import admin
from django.utils.html import format_html
from .models import Product


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ["name", "image_thumbnail", "price", "stock"]
    readonly_fields = ["image_preview"]

    @admin.display(description="Image")
    def image_thumbnail(self, obj):
        if obj.image:
            return format_html(
                '<img src="{}" width="48" height="48" '
                'style="object-fit: cover; border-radius: 4px;" />',
                obj.image.url,
            )
        return "-"

    @admin.display(description="Current Image")
    def image_preview(self, obj):
        if obj.image:
            return format_html(
                '<img src="{}" style="max-width: 300px; max-height: 300px; border-radius: 6px;" />',
                obj.image.url,
            )
        return "No image uploaded"
```

> **Note:** Older tutorials included `image_tag.allow_tags = True`. That attribute was removed in Django 2.0 — returning `format_html(...)` handles safe HTML rendering automatically. (On Django versions older than 3.2, set `image_thumbnail.short_description = "Image"` instead of `@admin.display`.)

## 3. Inline Image Previews

Works the same way inside `TabularInline` or `StackedInline`:

```python
class ProductImageInline(admin.TabularInline):
    model = ProductImage
    extra = 1
    readonly_fields = ["image_preview"]

    @admin.display(description="Preview")
    def image_preview(self, obj):
        if obj.image:
            return format_html('<img src="{}" height="80" />', obj.image.url)
        return "No image yet"


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    inlines = [ProductImageInline]
```

## 4. Guarding Against Missing Files

If a database record points to a deleted or missing file on storage, accessing `.url` or rendering can fail depending on your storage backend. Guard the preview method cleanly:

```python
@admin.display(description="Preview")
def image_preview(self, obj):
    try:
        if obj.image and obj.image.url:
            return format_html('<img src="{}" height="60" />', obj.image.url)
    except (ValueError, FileNotFoundError):
        pass
    return format_html('<span style="color: #888;">No image</span>')
```

## Make Sure Media Serving Works Locally

If images show up as broken icons in development, verify `MEDIA_URL`, `MEDIA_ROOT`, and `urls.py` are configured:

```python
# settings.py
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"
```

```python
# urls.py
from django.conf import settings
from django.conf.urls.static import static

urlpatterns = [
    # ... your routes ...
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
```

---

*Need help customizing Django admin? [Get in touch](/#contact).*
