// Objective-C bridge for OpusDecoderModule (Swift)

#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(OpusDecoderModule, NSObject)

RCT_EXTERN_METHOD(decode:(NSString *)inputPath
                  outputPath:(NSString *)outputPath
                  channels:(NSInteger)channels
                  sampleRate:(NSInteger)sampleRate
                  isOgg:(BOOL)isOgg
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end
