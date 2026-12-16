package com.heggo.apexpharaoh;

import android.app.Activity;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

/**
 * Apex Pharaoh — a thin shell around the single-file game.
 *
 * The game HTML lives in assets/index.html. It is served to the WebView over
 * https://appassets.androidplatform.net rather than file://, because a file:// page counts as an
 * opaque origin and its sign-in requests to Google would be refused. Served this way it behaves
 * like a normal https site, which is what the account feature needs.
 *
 * Two bridges are exposed to the page:
 *   FNStoreNative.installer() -> the package that installed this app (Play, Galaxy Store, ...)
 *   FNDeviceNative.model()    -> "Xiaomi Redmi 10 · Android 12"
 */
public class MainActivity extends Activity {

    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);

        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                return loader.shouldInterceptRequest(req.getUrl());
            }
        });

        web.addJavascriptInterface(new StoreBridge(), "FNStoreNative");
        web.addJavascriptInterface(new DeviceBridge(), "FNDeviceNative");

        setContentView(web);
        web.loadUrl("https://appassets.androidplatform.net/assets/index.html");
    }

    public class StoreBridge {
        @JavascriptInterface
        public String installer() {
            try {
                String p = getPackageManager().getInstallerPackageName(getPackageName());
                return p == null ? "" : p;
            } catch (Exception e) {
                return "";
            }
        }
    }

    public class DeviceBridge {
        @JavascriptInterface
        public String model() {
            String maker = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER;
            String name = Build.MODEL == null ? "" : Build.MODEL;
            String who = name.toLowerCase().startsWith(maker.toLowerCase()) ? name : (maker + " " + name);
            return who.trim() + " · Android " + Build.VERSION.RELEASE;
        }
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
