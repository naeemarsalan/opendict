Pod::Spec.new do |s|
  s.name         = 'PenBleSDK'
  s.version      = '1.0.0'
  s.summary      = 'PLAUD BLE SDK'
  s.homepage     = 'https://github.com/Plaud-AI/plaud-sdk'
  s.license      = { :type => 'MIT' }
  s.author       = 'PLAUD'
  s.platform     = :ios, '13.0'
  s.source       = { :path => '.' }
  s.vendored_frameworks = 'PenBleSDK.framework'
end
