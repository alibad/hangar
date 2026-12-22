require 'xcodeproj'
project=Xcodeproj::Project.new('Trips.xcodeproj')
target=project.new_target(:ui_test_bundle,'Trips',:ios,'17.0')
target.source_build_phase.add_file_reference(project.main_group.new_file('Trips.swift'))
target.build_configurations.each do |c|
 c.build_settings['PRODUCT_BUNDLE_IDENTIFIER']='local.hangar.TripsUITests'
 c.build_settings['GENERATE_INFOPLIST_FILE']='YES'
 c.build_settings['SWIFT_VERSION']='5.0'
end
scheme=Xcodeproj::XCScheme.new
scheme.add_build_target(target)
scheme.add_test_target(target)
scheme.save_as(project.path,'Trips',true)
project.save
