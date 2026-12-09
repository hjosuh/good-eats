Pod::Spec.new do |s|
  s.name           = 'PlaceSearch'
  s.version        = '1.0.0'
  s.summary        = 'Apple Maps place search for Good Eats'
  s.description    = 'Searches Apple Maps for named places and the places to eat in a map region.'
  s.license        = 'UNLICENSED'
  s.author         = 'Good Eats'
  s.homepage       = 'https://github.com/hjosuh/good-eats'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/hjosuh/good-eats.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'MapKit'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
