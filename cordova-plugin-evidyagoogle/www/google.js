var exec = require("cordova/exec");

/** Ask the phone for a Google account. success(idToken), error({code, message}); code is "cancelled" when the student closed the sheet. */
exports.signIn = function (serverClientId, success, error) {
    exec(success, error, "EvidyaGoogle", "signIn", [serverClientId]);
};
