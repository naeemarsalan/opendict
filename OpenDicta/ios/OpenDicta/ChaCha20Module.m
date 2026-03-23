// Objective-C bridge for ChaCha20Module (Swift)

#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(ChaCha20Module, NSObject)

RCT_EXTERN_METHOD(encrypt:(NSString *)plaintextBase64
                  key:(NSString *)keyBase64
                  nonce:(NSString *)nonceBase64
                  ad:(NSString *)adBase64
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(decrypt:(NSString *)ciphertextBase64
                  key:(NSString *)keyBase64
                  nonce:(NSString *)nonceBase64
                  ad:(NSString *)adBase64
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(rsaDecrypt:(NSString *)ciphertextBase64
                  privateKeyPem:(NSString *)privateKeyPem
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(generateRSAKeyPair:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end
