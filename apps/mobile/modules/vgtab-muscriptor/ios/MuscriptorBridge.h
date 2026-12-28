#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

typedef void (^MuscriptorProgressBlock)(
    NSString *stage,
    float progress,
    NSInteger chunkIndex,
    NSInteger chunkCount,
    double finalizedThroughSec,
    NSString *message
);

@interface MuscriptorBridge : NSObject

+ (BOOL)isMetalAvailable;
+ (void)cancel;
+ (nullable NSDictionary *)transcribeModelPath:(NSString *)modelPath
                                    pcmSamples:(const float *)pcmSamples
                                   sampleCount:(NSInteger)sampleCount
                              instrumentGroups:(NSArray<NSString *> *)instrumentGroups
                                preludeForcing:(BOOL)preludeForcing
                                        leadIn:(BOOL)leadIn
                                   silenceGate:(BOOL)silenceGate
                                     preferCpu:(BOOL)preferCpu
                                    onProgress:(MuscriptorProgressBlock)onProgress
                                         error:(NSError **)error;

@end

NS_ASSUME_NONNULL_END
