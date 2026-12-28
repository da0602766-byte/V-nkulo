package com.vinkulo.app;

import android.animation.ValueAnimator;
import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.os.Build;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** Native fallback also works when WebView or the network cannot render a page. */
final class ConnectionNotice extends FrameLayout {
    ConnectionNotice(Context context, Runnable retry) {
        super(context);
        boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        int ink = dark ? 0xffedf1f5 : 0xff1b2332;
        int accent = dark ? 0xffb7a5ff : 0xff6243d7;
        setBackgroundColor(dark ? 0xff15181d : 0xfff7f8fa);
        int gap = (int) (20 * getResources().getDisplayMetrics().density);
        LinearLayout content = new LinearLayout(context);
        content.setOrientation(LinearLayout.VERTICAL); content.setGravity(Gravity.CENTER);
        content.setPadding(gap, gap, gap, gap);
        FrameLayout.LayoutParams position = new FrameLayout.LayoutParams(
                Math.min(getResources().getDisplayMetrics().widthPixels, gap * 24), -1, Gravity.CENTER);
        ScrollView scroll = new ScrollView(context);
        scroll.setFillViewport(true);
        scroll.addView(content, new FrameLayout.LayoutParams(-1, -2));
        addView(scroll, position);
        View signal = new Signal(context, accent);
        signal.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        content.addView(signal, new LinearLayout.LayoutParams(gap * 4, gap * 4));
        TextView title = new TextView(context);
        title.setText("Você está sem internet");
        title.setTextSize(22); title.setTextColor(ink); title.setGravity(Gravity.CENTER);
        title.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        title.setPadding(0, gap, 0, gap / 2); content.addView(title);
        TextView detail = new TextView(context);
        detail.setText("Confira o Wi-Fi ou os dados móveis. O Vínkulo volta automaticamente quando a conexão retornar.");
        detail.setTextSize(16); detail.setTextColor(dark ? 0xffaeb9c6 : 0xff515e72); detail.setGravity(Gravity.CENTER);
        detail.setPadding(0, 0, 0, gap); content.addView(detail);
        Button button = new Button(context);
        button.setText("Tentar novamente");
        button.setBackgroundTintList(android.content.res.ColorStateList.valueOf(accent));
        button.setTextColor(dark ? 0xff171221 : Color.WHITE);
        button.setAllCaps(false); button.setTextSize(16); button.setMinHeight((int)(48 * getResources().getDisplayMetrics().density));
        button.setOnClickListener(v -> retry.run()); content.addView(button);
    }

    private static final class Signal extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private ValueAnimator animator;
        private float pulse = 1;
        private final int color;
        Signal(Context context, int color) { super(context); this.color = color; }
        @Override protected void onAttachedToWindow() {
            super.onAttachedToWindow();
            boolean animate = Build.VERSION.SDK_INT >= 26 ? ValueAnimator.areAnimatorsEnabled()
                    : android.provider.Settings.Global.getFloat(getContext().getContentResolver(), android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1) > 0;
            if (!animate) return;
            animator = ValueAnimator.ofFloat(.35f, 1f); animator.setDuration(1100);
            animator.setRepeatCount(ValueAnimator.INFINITE); animator.setRepeatMode(ValueAnimator.REVERSE);
            animator.addUpdateListener(value -> { pulse = (float) value.getAnimatedValue(); invalidate(); }); animator.start();
        }
        @Override protected void onDetachedFromWindow() { if (animator != null) animator.cancel(); super.onDetachedFromWindow(); }
        @Override protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            float w = getWidth(), center = w / 2, y = getHeight() * .8f;
            paint.setColor(color); paint.setAlpha((int)(255 * pulse));
            paint.setStyle(Paint.Style.STROKE); paint.setStrokeWidth(w * .055f); paint.setStrokeCap(Paint.Cap.ROUND);
            for (float radius : new float[]{w * .26f, w * .48f}) canvas.drawArc(center-radius,y-radius,center+radius,y+radius,225,90,false,paint);
            paint.setStyle(Paint.Style.FILL); canvas.drawCircle(center,y,w*.055f,paint);
            paint.setAlpha(255); paint.setStrokeWidth(w*.05f); canvas.drawLine(w*.23f,w*.16f,w*.77f,w*.8f,paint);
        }
    }
}
