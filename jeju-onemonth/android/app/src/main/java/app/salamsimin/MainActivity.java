package app.salamsimin;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;

/**
 * 살암시민 앱: 배포된 주소를 그대로 앱 화면으로 보여 줘요.
 * 서버와 데이터베이스는 인터넷 주소의 것을 그대로 써요. 앱 안에는 키나 비밀번호가 없어요.
 */
public class MainActivity extends Activity {
    static final String HOST = "salamsimin.vercel.app";
    static final String HOME = "https://" + HOST + "/";
    // 화면(index.html)이 이 표시를 보고 "앱으로 설치하기" 안내를 숨겨요
    static final String APP_MARK = " SalamsiminApp/1.0";

    private WebView web;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true); // 시험용 판에서만 켜요
        }
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.sand));
        // 웹 화면은 자기 여백을 무시해요. 바깥 틀에 여백을 줘서 상태 표시줄 아래부터 보이게 해요
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(getColor(R.color.sand));
        frame.addView(web, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(frame);
        fitSystemBars(frame);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true); // 로그인 상태와 '로그인 없이 쓰기' 기록이 여기에 남아요
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setUserAgentString(s.getUserAgentString() + APP_MARK);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if ("https".equals(u.getScheme()) && HOST.equals(u.getHost())) return false; // 살암시민 화면은 앱 안에서
                openOutside(u); // 버스 정보 같은 바깥 사이트는 휴대폰 브라우저로
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) showOffline(view);
            }
        });

        if (saved != null) web.restoreState(saved);
        if (saved == null || web.getUrl() == null) web.loadUrl(startUrl(getIntent()));

        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBackOrClose);
        }
    }

    // 상태 표시줄과 아래 버튼 줄, 키보드에 화면이 가리지 않게 그만큼 띄워요
    private void fitSystemBars(View v) {
        v.setOnApplyWindowInsetsListener((view, in) -> {
            int l, t, r, b;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets i = in.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                l = i.left; t = i.top; r = i.right; b = i.bottom;
            } else {
                l = in.getSystemWindowInsetLeft(); t = in.getSystemWindowInsetTop();
                r = in.getSystemWindowInsetRight(); b = in.getSystemWindowInsetBottom();
            }
            view.setPadding(l, t, r, b);
            return in;
        });
    }

    private String startUrl(Intent i) {
        Uri u = i == null ? null : i.getData();
        if (u != null && "https".equals(u.getScheme()) && HOST.equals(u.getHost())) return u.toString();
        return HOME;
    }

    private void openOutside(Uri u) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u));
        } catch (ActivityNotFoundException e) {
            // 열 앱이 없으면 그대로 둬요
        }
    }

    private void showOffline(WebView view) {
        String html = "<!doctype html><html lang=ko><meta name=viewport content='width=device-width,initial-scale=1'>"
                + "<body style='margin:0;font-family:sans-serif;background:#faf6ef;color:#2f3437;"
                + "display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center'>"
                + "<div style='padding:24px'><h1 style='font-size:22px'>인터넷에 연결되지 않았어요</h1>"
                + "<p style='color:#5a6265;line-height:1.6'>와이파이나 모바일 데이터가 켜져 있는지 확인하고<br>다시 해 주세요.</p>"
                + "<a href='" + HOME + "' style='display:inline-block;margin-top:12px;padding:14px 28px;border-radius:26px;"
                + "background:#0b7476;color:#fff;text-decoration:none;font-weight:600'>다시 해 볼래요</a></div></body></html>";
        view.loadDataWithBaseURL(HOME, html, "text/html", "utf-8", HOME);
    }

    private void goBackOrClose() {
        if (web.canGoBack()) web.goBack();
        else finish();
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() { // 안드로이드 12 이하에서 뒤로 가기
        goBackOrClose();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        Uri u = intent.getData();
        if (u != null) web.loadUrl(startUrl(intent));
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
