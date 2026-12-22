import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, SafeAreaView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { WebView } from "react-native-webview";

const DRIVER_WEB_URL = "https://driver.balusolutions.in";

export default function App() {
  const webView = useRef<WebView>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);

  const goBack = useCallback(() => {
    if (canGoBack) {
      webView.current?.goBack();
      return true;
    }
    return false;
  }, [canGoBack]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", goBack);
    return () => subscription.remove();
  }, [goBack]);

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor="#07110d" />
      <WebView
        ref={webView}
        source={{ uri: DRIVER_WEB_URL }}
        style={styles.webview}
        originWhitelist={["https://*"]}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        cacheEnabled
        pullToRefreshEnabled
        setSupportMultipleWindows={false}
        onLoadStart={() => { setLoading(true); setFailed(false); }}
        onLoadEnd={() => setLoading(false)}
        onNavigationStateChange={(state) => setCanGoBack(state.canGoBack)}
        onError={() => { setLoading(false); setFailed(true); }}
        onHttpError={(event) => {
          if (event.nativeEvent.statusCode >= 500) setFailed(true);
        }}
        renderLoading={() => (
          <View style={styles.loading}>
            <ActivityIndicator size="large" color="#a6e66a" />
            <Text style={styles.loadingText}>Loading FleetOS Driver…</Text>
          </View>
        )}
      />
      {loading && (
        <View pointerEvents="none" style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#a6e66a" />
        </View>
      )}
      {failed && (
        <View style={styles.errorOverlay}>
          <Text style={styles.errorTitle}>Unable to load FleetOS Driver</Text>
          <Text style={styles.errorText}>Check your internet connection and try again.</Text>
          <TouchableOpacity style={styles.retry} onPress={() => webView.current?.reload()}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#07110d" },
  webview: { flex: 1, backgroundColor: "#07110d" },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#07110d" },
  loadingOverlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", backgroundColor: "#07110d" },
  loadingText: { color: "#f5f7f5", marginTop: 12, fontSize: 15 },
  errorOverlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", padding: 28, backgroundColor: "#07110d" },
  errorTitle: { color: "#f5f7f5", fontSize: 20, fontWeight: "700", textAlign: "center" },
  errorText: { color: "#9eafa4", fontSize: 15, textAlign: "center", marginTop: 10 },
  retry: { marginTop: 22, backgroundColor: "#a6e66a", borderRadius: 12, paddingHorizontal: 30, paddingVertical: 13 },
  retryText: { color: "#07110d", fontSize: 16, fontWeight: "700" }
});
