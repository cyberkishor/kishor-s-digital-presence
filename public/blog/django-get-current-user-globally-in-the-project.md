---
title: "Django: Get Current User Globally in the Project"
slug: "django-get-current-user-globally-in-the-project"
date: "2015-07-07"
excerpt: "Access the current authenticated user globally anywhere in your Django project — in models, signals, and utility functions — using middleware and contextvars."
cover: "/blog/images/django-cover.jpg"
readTime: "6 min read"
category: "Django"
author: "Kishor Kumar Mahato"
status: "published"
featured: "false"
---

In Django, the current user is normally only available inside views through `request.user`. But in real projects, you often need to know **who triggered an action** in places where `request` isn't passed around:

- Model `save()` methods (e.g., auto-populating `created_by` and `updated_by`)
- Django `pre_save` / `post_save` signal handlers for audit trails
- Shared service or logging utility functions

This guide shows how to make the current user globally accessible across your Django project cleanly and safely — first using Python's modern `contextvars` (async- and thread-safe), along with the classic `threading.local()` pattern and important production caveats.

> *Originally written for thread-local middleware in 2015 and updated for modern Django (4.x/5.x) with `contextvars`.*

## The Modern Solution: `contextvars` + Middleware

In Python 3.7+ and modern Django (including ASGI/async views), `contextvars.ContextVar` is preferred over `threading.local()` because each request — whether synchronous or asynchronous — gets its own isolated context, and resetting the token in a `finally` block guarantees the user never leaks into another request.

### Step 1: Create the Middleware

Create `middleware.py` inside one of your core apps (for example `core/middleware.py`):

```python
# core/middleware.py
from contextvars import ContextVar

_current_user: ContextVar = ContextVar("current_user", default=None)


def get_current_user():
    """
    Return the current request's user from context, or None if called
    outside an HTTP request (e.g. management commands or Celery tasks).
    """
    return _current_user.get()


def get_current_authenticated_user():
    """Return the current user only if authenticated, otherwise None."""
    user = get_current_user()
    if user and getattr(user, "is_authenticated", False):
        return user
    return None


class CurrentUserMiddleware:
    """
    Stores the active request user in a ContextVar for the duration of the
    request and always resets it afterward.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        token = _current_user.set(getattr(request, "user", None))
        try:
            return self.get_response(request)
        finally:
            _current_user.reset(token)
```

### Step 2: Register the Middleware

Add `CurrentUserMiddleware` to `MIDDLEWARE` in `settings.py`. Make sure it comes **after** `AuthenticationMiddleware` so `request.user` is already populated:

```python
# settings.py
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "core.middleware.CurrentUserMiddleware",  # Must be after AuthenticationMiddleware
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
```

## Usage Examples

### 1. In a Model (`created_by` / `updated_by`)

```python
# articles/models.py
from django.conf import settings
from django.db import models
from core.middleware import get_current_authenticated_user


class Article(models.Model):
    title = models.CharField(max_length=200)
    content = models.TextField()
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_articles",
    )
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="updated_articles",
    )

    def save(self, *args, **kwargs):
        user = get_current_authenticated_user()
        if user:
            if not self.pk and not self.created_by_id:
                self.created_by = user
            self.updated_by = user
        super().save(*args, **kwargs)
```

### 2. In a Django Signal Handler

```python
# audit/signals.py
from django.db.models.signals import pre_save
from django.dispatch import receiver
from core.middleware import get_current_authenticated_user


@receiver(pre_save)
def set_audit_user(sender, instance, **kwargs):
    if not hasattr(instance, "updated_by"):
        return

    user = get_current_authenticated_user()
    if user:
        instance.updated_by = user
```

### 3. In a Utility Function

```python
# audit/utils.py
from core.middleware import get_current_authenticated_user
from .models import ActionLog


def log_action(action, obj):
    ActionLog.objects.create(
        user=get_current_authenticated_user(),
        action=action,
        content_object=obj,
    )
```

## Classic `threading.local()` Alternative (Sync-Only)

If you are maintaining an older synchronous WSGI-only Django codebase, you may still see `threading.local()` used instead of `ContextVar`. Always wrap cleanup in `try ... finally` so exceptions never leave stale user data on a reused worker thread:

```python
import threading

_thread_locals = threading.local()


def get_current_user():
    return getattr(_thread_locals, "user", None)


class GlobalUserMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        _thread_locals.user = getattr(request, "user", None)
        try:
            return self.get_response(request)
        finally:
            _thread_locals.user = None
```

If you prefer a battle-tested third-party package instead of maintaining custom middleware, `django-currentuser` provides `ThreadLocalUserMiddleware` and a `CurrentUserField` out of the box.

## Caveats & Best Practices

1. **Management commands & shell scripts** — Outside an HTTP request, `get_current_user()` returns `None`. Always guard against `None` and allow `null=True, blank=True` on audit ForeignKeys.
2. **Celery / background tasks** — Background workers run in separate processes without the HTTP request context. Pass `user_id` explicitly as a task argument and fetch the user inside the task.
3. **Django REST Framework (DRF) token/JWT auth** — DRF authenticates at the view level *after* Django middleware runs. If you rely on DRF `TokenAuthentication` or JWT rather than session auth, `request.user` is still `AnonymousUser` during middleware execution; pass `request.user` explicitly from serializers/views (`serializer.save(updated_by=request.user)`).
4. **Testing** — In unit tests that call `model.save()` directly without the test client, mock `get_current_authenticated_user()` or set the context explicitly:

```python
from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.test import TestCase

User = get_user_model()


class ArticleModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="kishor", password="secret")

    @patch("articles.models.get_current_authenticated_user")
    def test_save_sets_created_by(self, mock_get_user):
        mock_get_user.return_value = self.user
        article = Article.objects.create(title="Hello", content="World")
        self.assertEqual(article.created_by, self.user)
```

---

*Building complex Django applications? [Let's discuss](/#contact).*
