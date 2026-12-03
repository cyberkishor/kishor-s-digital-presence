---
title: "Django ModelAdmin: Control Clickable Links with get_list_display_links"
slug: "django-model-admin-get_list_display_links"
date: "2015-06-05"
excerpt: "Dynamically control which columns are clickable links in Django ModelAdmin changelists using get_list_display_links based on user roles and permissions."
cover: "/blog/images/django-cover.jpg"
readTime: "4 min read"
category: "Django"
author: "Kishor Kumar Mahato"
status: "published"
featured: "false"
---

By default, Django's `ModelAdmin` makes the first column in `list_display` a clickable link to the object's edit page. When you need different columns to be clickable — or want to disable clickable links completely for certain roles — override `get_list_display_links()` on your `ModelAdmin`.

> *Originally published in 2015 and updated for modern Django (`has_perm`, single-query group checks, and `view` permissions).*

## How `get_list_display_links` Works

Django calls `ModelAdmin.get_list_display_links(self, request, list_display)` every time the admin changelist is rendered:

- **Return a list/tuple of field names** (all present in `list_display`) to make those columns clickable.
- **Return `None`** to disable all clickable links in the changelist.
- **Return `super().get_list_display_links(request, list_display)`** to fall back to Django's default behavior (`list_display_links` or the first column).

## Basic Example: Superuser vs. Group Check

In your `admin.py`:

```python
from django.contrib import admin
from .models import Employee


@admin.register(Employee)
class EmployeeAdmin(admin.ModelAdmin):
    list_display = ["get_full_name", "email", "department", "is_active"]

    def get_list_display_links(self, request, list_display):
        """
        Make name and email clickable for superusers and Administrators;
        disable clickable links for everyone else.
        """
        is_admin = (
            request.user.is_superuser
            or request.user.groups.filter(name="Administrator").exists()
        )
        if is_admin:
            return ["get_full_name", "email"]

        return None
```

Using `.groups.filter(name="Administrator").exists()` avoids fetching an extra `Group` object and executes a clean single `EXISTS` query.

## Permission-Based Clickable Columns

Checking Django model permissions (`has_perm`) scales better than hardcoding group names across environments:

```python
from django.contrib import admin
from .models import Order


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ["order_number", "customer", "total", "status", "created_at"]

    def get_list_display_links(self, request, list_display):
        user = request.user

        if user.is_superuser:
            return ["order_number", "customer"]

        if user.has_perm("orders.change_order"):
            return ["order_number"]

        # Read-only / view-only users: no clickable detail links
        return None
```

## Multi-Group Access Control

When multiple roles share an admin changelist, fetch the user's group names once as a `set`:

```python
from django.contrib import admin
from .models import Document


@admin.register(Document)
class DocumentAdmin(admin.ModelAdmin):
    list_display = ["title", "author", "category", "created_at"]

    def get_list_display_links(self, request, list_display):
        user = request.user
        user_groups = set(user.groups.values_list("name", flat=True))

        full_access_groups = {"Administrator", "Editor"}
        limited_access_groups = {"Reviewer"}

        if user.is_superuser or (user_groups & full_access_groups):
            return ["title", "author"]

        if user_groups & limited_access_groups:
            return ["title"]

        return None
```

## Making All Columns Clickable

If you want every displayed column in `list_display` to link to the change page:

```python
@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ["name", "sku", "price", "stock"]

    def get_list_display_links(self, request, list_display):
        return list_display
```

## Combining with Row Filtering and Object Permissions

`get_list_display_links()` applies at the changelist level and does not receive individual model instances. Combine it with `get_queryset()` and `has_change_permission()` when users should only edit their own records:

```python
@admin.register(Article)
class ArticleAdmin(admin.ModelAdmin):
    list_display = ["title", "author", "status", "published_at"]
    list_filter = ["status", "author"]
    search_fields = ["title", "content"]

    def get_list_display_links(self, request, list_display):
        if request.user.is_superuser or request.user.has_perm("blog.change_article"):
            return ["title"]
        return None

    def get_queryset(self, request):
        qs = super().get_queryset(request)
        if request.user.is_superuser:
            return qs
        return qs.filter(author=request.user)

    def has_change_permission(self, request, obj=None):
        if request.user.is_superuser:
            return True
        if obj is None:
            return super().has_change_permission(request, obj)
        return obj.author_id == request.user.id
```

## Key Takeaways

1. **Return `None`** to disable all clickable links in the changelist.
2. **Return a list or tuple of field names** that also appear in `list_display`.
3. **Prefer `has_perm()` or `.groups.filter(...).exists()`** over hardcoding primary keys or making redundant queries.
4. **Pair with `has_change_permission()`** — hiding links is UI convenience, not security enforcement.

---

*Building custom Django admin interfaces? [Let's discuss](/#contact).*
