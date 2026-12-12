package com.evidya.google;

import android.app.Activity;
import android.os.CancellationSignal;

import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;

import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

import org.apache.cordova.CallbackContext;
import org.apache.cordova.CordovaPlugin;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.concurrent.Executors;

/** Sign in with Google through the phone's Credential Manager; hands the Google ID token to the app. */
public class EvidyaGoogle extends CordovaPlugin {

    @Override
    public boolean execute(String action, JSONArray args, CallbackContext callbackContext) throws JSONException {
        if (!"signIn".equals(action)) {
            return false;
        }
        final String serverClientId = args.getString(0);
        final Activity activity = cordova.getActivity();
        activity.runOnUiThread(() -> signIn(activity, serverClientId, callbackContext));
        return true;
    }

    private void signIn(Activity activity, String serverClientId, CallbackContext cb) {
        try {
            CredentialManager manager = CredentialManager.create(activity);
            GetSignInWithGoogleOption option = new GetSignInWithGoogleOption.Builder(serverClientId).build();
            GetCredentialRequest request = new GetCredentialRequest.Builder().addCredentialOption(option).build();
            manager.getCredentialAsync(activity, request, new CancellationSignal(), Executors.newSingleThreadExecutor(),
                new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                    @Override
                    public void onResult(GetCredentialResponse result) {
                        Credential credential = result.getCredential();
                        if (credential instanceof CustomCredential
                                && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                            try {
                                GoogleIdTokenCredential google =
                                    GoogleIdTokenCredential.createFrom(((CustomCredential) credential).getData());
                                cb.success(google.getIdToken());
                            } catch (Exception e) {
                                fail(cb, "failed", String.valueOf(e.getMessage()));
                            }
                        } else {
                            fail(cb, "failed", "Unexpected credential type");
                        }
                    }

                    @Override
                    public void onError(GetCredentialException e) {
                        if (e instanceof GetCredentialCancellationException) {
                            fail(cb, "cancelled", "Cancelled");
                        } else if (e instanceof NoCredentialException) {
                            fail(cb, "nocredential", String.valueOf(e.getMessage()));
                        } else {
                            fail(cb, "failed", e.getType() + ": " + e.getMessage());
                        }
                    }
                });
        } catch (Exception e) {
            fail(cb, "failed", String.valueOf(e.getMessage()));
        }
    }

    private static void fail(CallbackContext cb, String code, String message) {
        try {
            JSONObject o = new JSONObject();
            o.put("code", code);
            o.put("message", message);
            cb.error(o);
        } catch (JSONException ignored) {
            cb.error(message);
        }
    }
}
