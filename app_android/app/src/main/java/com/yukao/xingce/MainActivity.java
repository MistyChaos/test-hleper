package com.yukao.xingce;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.view.Window;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.window.OnBackInvokedDispatcher;

/**
 * Minimal, fully offline WebView shell for 豫考行测.
 *
 * Loads file:///android_asset/www/index.html and allows navigation only inside that
 * local directory. There is no INTERNET permission, so the app cannot reach the network.
 */
public class MainActivity extends Activity {

    private static final String TAG = "YukaoShell";
    private static final String INDEX_URL = "file:///android_asset/www/index.html";
    private static final String ASSET_WWW_PREFIX = "/android_asset/www/";

    private WebView webView;
    private View errorView;
    private ProgressBar progressBar;
    private boolean rendererGone = false;

    /**
     * Force light UI configuration. The app has a light-only design; this also keeps
     * WebView's prefers-color-scheme in light mode even when the phone is in dark mode.
     */
    @Override
    protected void attachBaseContext(Context newBase) {
        Configuration config = new Configuration(newBase.getResources().getConfiguration());
        if ((config.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES) {
            config.uiMode = (config.uiMode & ~Configuration.UI_MODE_NIGHT_MASK)
                    | Configuration.UI_MODE_NIGHT_NO;
            super.attachBaseContext(newBase.createConfigurationContext(config));
        } else {
            super.attachBaseContext(newBase);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);
        // Must run after setContentView so the decor (and its insets controller) exists.
        configureSystemBars();

        final FrameLayout root = findViewById(R.id.root);
        applyEdgeToEdgeInsets(root);

        webView = findViewById(R.id.webview);
        errorView = findViewById(R.id.error_view);
        progressBar = findViewById(R.id.progress);

        Button retry = findViewById(R.id.retry);
        retry.setOnClickListener(v -> {
            if (rendererGone) {
                // A destroyed renderer cannot be reused; rebuild the activity.
                recreate();
                return;
            }
            errorView.setVisibility(View.GONE);
            webView.setVisibility(View.VISIBLE);
            progressBar.setVisibility(View.VISIBLE);
            webView.loadUrl(INDEX_URL);
        });

        configureWebView();
        registerBackFallback();

        if (savedInstanceState != null && webView.restoreState(savedInstanceState) != null) {
            // Previous page/history was restored by the system.
        } else {
            webView.loadUrl(INDEX_URL);
        }
    }

    private void configureSystemBars() {
        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        window.setStatusBarColor(Color.WHITE);
        if (Build.VERSION.SDK_INT >= 26) {
            window.setNavigationBarColor(Color.WHITE);
        } else {
            // Pre-26 cannot draw dark navigation-bar icons; use a dark bar instead.
            window.setNavigationBarColor(Color.BLACK);
        }

        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(mask, mask);
            } else {
                int flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                if (Build.VERSION.SDK_INT >= 26) {
                    flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                }
                window.getDecorView().setSystemUiVisibility(flags);
            }
        } else {
            int flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) {
                flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            window.getDecorView().setSystemUiVisibility(flags);
        }
    }

    /**
     * Android 15 (API 35) enforces edge-to-edge for apps targeting SDK 35+.
     * In that case the activity content sits under the system bars, so pad the
     * root by the system-bar insets. Older releases already lay content out
     * below the bars, so no padding is applied there (avoids double spacing).
     */
    private void applyEdgeToEdgeInsets(View root) {
        if (Build.VERSION.SDK_INT < 35) {
            return;
        }
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            int left = insets.getSystemWindowInsetLeft();
            int top = insets.getSystemWindowInsetTop();
            int right = insets.getSystemWindowInsetRight();
            // The bottom inset includes the IME when the keyboard is showing.
            int bottom = insets.getSystemWindowInsetBottom();
            if (v.getPaddingLeft() != left || v.getPaddingTop() != top
                    || v.getPaddingRight() != right || v.getPaddingBottom() != bottom) {
                v.setPadding(left, top, right, bottom);
            }
            return insets;
        });
        root.requestApplyInsets();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);

        // Local assets only.
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(false);
        // Not needed for the bundled front end; keep file-origin isolation.
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setBlockNetworkLoads(true);

        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        // Lock the WebView to light rendering regardless of system dark mode.
        if (Build.VERSION.SDK_INT >= 33) {
            settings.setAlgorithmicDarkeningAllowed(false);
        } else if (Build.VERSION.SDK_INT >= 29) {
            settings.setForceDark(WebSettings.FORCE_DARK_OFF);
        }

        webView.setBackgroundColor(Color.WHITE);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setWebViewClient(new LocalWebViewClient());
        webView.setWebChromeClient(new LocalWebChromeClient());
    }

    /** Only file:// URLs inside assets/www (and about:blank) may be navigated to. */
    private static boolean isAllowedUrl(Uri uri) {
        if (uri == null) {
            return false;
        }
        String scheme = uri.getScheme();
        if ("about".equals(scheme)) {
            return "blank".equals(uri.getSchemeSpecificPart());
        }
        if (!"file".equals(scheme)) {
            return false;
        }
        String path = uri.getPath();
        if (path == null || path.contains("..")) {
            return false;
        }
        return path.startsWith(ASSET_WWW_PREFIX);
    }

    private void showError() {
        if (progressBar != null) {
            progressBar.setVisibility(View.GONE);
        }
        if (webView != null && !rendererGone) {
            webView.setVisibility(View.GONE);
        }
        if (errorView != null) {
            errorView.setVisibility(View.VISIBLE);
        }
    }

    private final class LocalWebViewClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            boolean allowed = isAllowedUrl(request.getUrl());
            if (!allowed) {
                Log.w(TAG, "Blocked external navigation: " + request.getUrl());
            }
            return !allowed;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            if (progressBar != null) {
                progressBar.setVisibility(View.VISIBLE);
            }
            if (!rendererGone && errorView != null) {
                errorView.setVisibility(View.GONE);
            }
            if (webView != null && !rendererGone) {
                webView.setVisibility(View.VISIBLE);
            }
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (progressBar != null) {
                progressBar.setVisibility(View.GONE);
            }
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request,
                                    WebResourceError error) {
            if (request.isForMainFrame()) {
                Log.e(TAG, "Main frame failed: " + error.getErrorCode()
                        + " " + error.getDescription());
                showError();
            }
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            Log.e(TAG, "WebView renderer gone, didCrash=" + detail.didCrash());
            rendererGone = true;
            if (view != null) {
                ViewParent parent = view.getParent();
                if (parent instanceof ViewGroup) {
                    ((ViewGroup) parent).removeView(view);
                }
            }
            showError();
            // Return true: we handled it ourselves instead of letting the app crash.
            return true;
        }
    }

    /** Supplies native dialogs for alert/confirm/prompt used by the web front end. */
    private final class LocalWebChromeClient extends WebChromeClient {
        @Override
        public boolean onJsAlert(WebView view, String url, String message,
                                 final JsResult result) {
            AlertDialog dialog = new AlertDialog.Builder(MainActivity.this)
                    .setTitle(R.string.app_name)
                    .setMessage(message)
                    .setPositiveButton(android.R.string.ok, (d, w) -> result.confirm())
                    .setOnCancelListener(d -> result.cancel())
                    .create();
            dialog.setCanceledOnTouchOutside(false);
            dialog.show();
            return true;
        }

        @Override
        public boolean onJsConfirm(WebView view, String url, String message,
                                   final JsResult result) {
            AlertDialog dialog = new AlertDialog.Builder(MainActivity.this)
                    .setTitle(R.string.app_name)
                    .setMessage(message)
                    .setPositiveButton(android.R.string.ok, (d, w) -> result.confirm())
                    .setNegativeButton(android.R.string.cancel, (d, w) -> result.cancel())
                    .setOnCancelListener(d -> result.cancel())
                    .create();
            dialog.setCanceledOnTouchOutside(false);
            dialog.show();
            return true;
        }

        @Override
        public boolean onJsPrompt(WebView view, String url, String message,
                                  String defaultValue, final JsPromptResult result) {
            final EditText input = new EditText(MainActivity.this);
            input.setInputType(InputType.TYPE_CLASS_TEXT);
            if (defaultValue != null) {
                input.setText(defaultValue);
                input.setSelection(input.getText().length());
            }
            AlertDialog dialog = new AlertDialog.Builder(MainActivity.this)
                    .setTitle(R.string.app_name)
                    .setMessage(message)
                    .setView(input)
                    .setPositiveButton(android.R.string.ok,
                            (d, w) -> result.confirm(input.getText().toString()))
                    .setNegativeButton(android.R.string.cancel, (d, w) -> result.cancel())
                    .setOnCancelListener(d -> result.cancel())
                    .create();
            dialog.setCanceledOnTouchOutside(false);
            dialog.show();
            return true;
        }

        @Override
        public boolean onConsoleMessage(ConsoleMessage cm) {
            Log.d(TAG, cm.message() + " @" + cm.sourceId() + ":" + cm.lineNumber());
            return true;
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null && !rendererGone) {
            webView.onResume();
        }
    }

    @Override
    protected void onPause() {
        if (webView != null && !rendererGone) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        if (webView != null && !rendererGone) {
            webView.saveState(outState);
        }
        super.onSaveInstanceState(outState);
    }

    /**
     * The manifest opts out of predictive back (so legacy onBackPressed keeps working),
     * but register a handler anyway for OS releases that ignore the opt-out.
     */
    private void registerBackFallback() {
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
    }

    private void handleBack() {
        if (webView != null && !rendererGone && webView.canGoBack()) {
            webView.goBack();
        } else {
            finish();
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleBack();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            ViewParent parent = webView.getParent();
            if (parent instanceof ViewGroup) {
                ((ViewGroup) parent).removeView(webView);
            }
            if (!rendererGone) {
                webView.stopLoading();
            }
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
