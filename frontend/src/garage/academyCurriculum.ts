// Original Garage beginner training curriculum. Examples are hypothetical, not hardware specifications.
export const curriculum = [
  {
    "id": 1,
    "title": "Flight fundamentals",
    "goal": "Understand what makes a multirotor fly and how pilots command it.",
    "theory": [
      {
        "title": "What is a drone?",
        "text": "An uncrewed aircraft is an aircraft with no pilot on board. The aircraft, controller, communication links and supporting equipment form an uncrewed aircraft system (UAS). A quadcopter has four rotors; a hexacopter has six; an octocopter has eight. A fixed-wing aircraft uses wings for lift; a multirotor can hover."
      },
      {
        "title": "Forces and balance",
        "text": "Gravity produces weight downward. Rotors accelerate air downward and generate thrust in the opposite direction. In a level, steady hover, total upward thrust equals weight. To move forward, the drone tilts and directs some thrust horizontally; aerodynamic drag resists the motion."
      },
      {
        "title": "Attitude and motion",
        "text": "Roll is rotation about the front-to-back axis; pitch is rotation about the left-to-right axis; yaw is rotation about the vertical axis. Throttle controls overall thrust in basic modes. In altitude-assisted modes, stick movement may instead command climb or descent. Opposite rotor rotation directions help balance reaction torque."
      }
    ],
    "practical": [
      {
        "title": "Draw and label",
        "text": "On paper, draw a six-arm frame from above. Mark the front, centre, three axes and the direction of gravity. Draw a side view showing upward thrust. This is a paper exercise, not a motor installation diagram."
      },
      {
        "title": "Worked example",
        "text": "A hypothetical 1.8 kg aircraft weighs W = mg = 1.8 × 9.81 = 17.66 N. In ideal level hover, six equally loaded rotors each supply 17.66/6 = 2.94 N. This is a hover requirement, not a motor rating; manoeuvres, wind and losses require additional capacity."
      },
      {
        "title": "Observe safely",
        "text": "Use a simulator to increase collective thrust, then command small pitch, roll and yaw inputs. Notice that the drone moves differently when its nose points towards you. No real aircraft is required."
      }
    ],
    "quiz": [
      {
        "question": "How many rotors does a hexacopter have?",
        "options": [
          "Six.",
          "Four",
          "Eight"
        ],
        "correct": 0,
        "explanation": "Six."
      },
      {
        "question": "When hovering steadily, how does total thrust compare with weight?",
        "options": [
          "Twice weight",
          "Total upward thrust equals weight.",
          "Zero"
        ],
        "correct": 1,
        "explanation": "Total upward thrust equals weight."
      },
      {
        "question": "Which axis/control turns the nose left or right?",
        "options": [
          "Pitch",
          "Roll",
          "Yaw."
        ],
        "correct": 2,
        "explanation": "Yaw."
      }
    ],
    "checkpoint": "Identify the four controls and explain hover without looking at notes."
  },
  {
    "id": 2,
    "title": "Components and their functions",
    "goal": "Recognise the equipment in a drone and explain how each part interacts.",
    "theory": [
      {
        "title": "Airframe and propulsion",
        "text": "The frame connects the rotor arms to the central body. Each rotor uses a motor and compatible propeller; an electronic speed controller (ESC) converts battery DC into controlled electrical waveforms to drive a brushless motor. The propeller's handedness and rotation must match."
      },
      {
        "title": "Flight control and sensors",
        "text": "The flight controller (FC) is the onboard computer. An inertial measurement unit (IMU) combines gyroscopes and accelerometers to estimate motion. The barometer estimates altitude from pressure; GNSS estimates location; a compass estimates magnetic heading when available."
      },
      {
        "title": "Power and communication",
        "text": "A battery provides energy. A power distribution board or harness supplies the ESCs; a suitable regulated power module supplies electronics and may measure voltage/current. The radio transmitter sends pilot commands to a receiver. Telemetry exchanges status with a ground control station; telemetry is not necessarily the same link as pilot control."
      }
    ],
    "practical": [
      {
        "title": "Component identification",
        "text": "Make a table with component, purpose, connector type, rated voltage, maximum current, mass and source. Fill in the items available to you. Mark missing ratings UNKNOWN, never guess."
      },
      {
        "title": "Compare salvaged parts",
        "text": "Examine a disconnected nebulizer or other discarded appliance visually only. List screws, housings and rubber mounts for noncritical tabletop mock-ups. A mains AC compressor motor, salvaged wiring, unknown bearings and old fan blades are not approved flight components. Do not open or energize mains equipment for this exercise."
      },
      {
        "title": "Practice explaining",
        "text": "Explain aloud the command path (transmitter → receiver → FC → ESC → motor) and energy path (battery → distribution → ESC → motor). Sketch both; distinguish signals from power."
      }
    ],
    "quiz": [
      {
        "question": "What controls brushless motor speed?",
        "options": [
          "Battery alone",
          "ESC.",
          "GPS receiver"
        ],
        "correct": 1,
        "explanation": "ESC."
      },
      {
        "question": "Which sensor senses angular motion?",
        "options": [
          "Barometer",
          "Battery monitor",
          "Gyroscope."
        ],
        "correct": 2,
        "explanation": "Gyroscope."
      },
      {
        "question": "What is the difference between radio control and telemetry?",
        "options": [
          "Radio carries pilot commands; telemetry carries vehicle status/data and may support commands separately.",
          "They are always identical",
          "Telemetry is motor power"
        ],
        "correct": 0,
        "explanation": "Radio carries pilot commands; telemetry carries vehicle status/data and may support commands separately."
      }
    ],
    "checkpoint": "Name each major subsystem and distinguish its power and signal connections."
  },
  {
    "id": 3,
    "title": "Electricity and workshop skills",
    "goal": "Learn the electrical quantities and safe measurement techniques.",
    "theory": [
      {
        "title": "Voltage, current and resistance",
        "text": "Voltage (V) is electrical potential difference. Current (A) is charge flow. Resistance (Ω) opposes current. Ohm's law V = IR applies to an ohmic resistor. Power P = VI is measured in watts; energy E = Pt is measured in watt-hours when time is in hours."
      },
      {
        "title": "Series and parallel",
        "text": "Series components share a current and their voltage drops add. Parallel branches share voltage and currents add. A power bus distributes a supply to multiple branches; it is not a series chain. Polarity matters: connecting positive and negative incorrectly can destroy electronics."
      },
      {
        "title": "Tools and safety",
        "text": "Use a multimeter in the correct mode and socket. Check continuity only on an isolated, unpowered circuit. For voltage, use the voltage mode and connect across the circuit. Never place a meter set to current directly across a battery. Use eye protection, ventilation and appropriate tools; soldering needs supervised practice."
      }
    ],
    "practical": [
      {
        "title": "Low-energy practice circuit",
        "text": "With an instructor, use a current-limited educational DC source and a resistor rated for the chosen power. No lithium flight battery or mains circuit. Identify positive and negative, measure voltage across the resistor, compare with the calculated value, disconnect before changing connections."
      },
      {
        "title": "Worked example",
        "text": "A 100 Ω resistor connected to 3 V draws I = 3/100 = 0.03 A = 30 mA. It dissipates P = 3 × 0.03 = 0.09 W. A properly rated resistor is needed; this example is not a drone power circuit."
      },
      {
        "title": "Continuity and workmanship",
        "text": "With all power removed, test a spare wire end to end. Inspect a practice solder joint for cracks and shorts. Label wires. Do not probe live equipment, work on a damaged battery, or use a mains-powered salvaged compressor."
      }
    ],
    "quiz": [
      {
        "question": "What is the unit of current?",
        "options": [
          "Volt",
          "Ohm",
          "Ampere (A)."
        ],
        "correct": 2,
        "explanation": "Ampere (A)."
      },
      {
        "question": "Calculate power when 5 V supplies 0.2 A.",
        "options": [
          "1 W.",
          "25 W",
          "0.04 W"
        ],
        "correct": 0,
        "explanation": "1 W."
      },
      {
        "question": "When should continuity be measured?",
        "options": [
          "While the circuit is powered",
          "Only when isolated and unpowered.",
          "Only on a flight battery"
        ],
        "correct": 1,
        "explanation": "Only when isolated and unpowered."
      }
    ],
    "checkpoint": "Demonstrate safe meter mode selection and calculate voltage, current and power."
  },
  {
    "id": 4,
    "title": "Mechanical design and assembly",
    "goal": "Understand frame geometry, alignment and load paths before building.",
    "theory": [
      {
        "title": "The hexacopter reference",
        "text": "Our proposed design uses an aluminium hybrid frame: hollow 6061-T6 aluminium arms, central plates, interchangeable motor mounts and landing gear. The previously proposed dimensions are provisional, not verified structural specifications. No final rotor, motor, battery or payload is selected."
      },
      {
        "title": "Load paths and stiffness",
        "text": "Rotor thrust passes through motor mounts, arms and fasteners to the central body. Arms bend and twist under flight loads; holes, sharp corners and loose joints concentrate stress. Stiffness reduces deflection and helps prevent vibration, but excessive mass reduces endurance. CAD does not prove strength."
      },
      {
        "title": "Geometry and balance",
        "text": "A symmetrical layout helps even loading. The centre of gravity (CG) is the mass-weighted average position. Mount heavy items close to the centre and secure them. Rotor sweep envelopes require clearance from adjacent blades, cables and structure, including deflection. Actual fastener torque and tolerances must follow validated design and manufacturer data."
      }
    ],
    "practical": [
      {
        "title": "Dry fit (unpowered)",
        "text": "Gather a ruler, caliper, drawing, square and approved mock-up materials. Identify each arm and mounting surface. Measure lengths and diagonals; check symmetry; deburr safely with eye protection; use a dry fit before any permanent assembly. Keep all motors unpowered and propellers off."
      },
      {
        "title": "Worked example",
        "text": "Two mock-up masses lie along an x-axis: 0.4 kg at -0.10 m and 0.6 kg at +0.05 m. xCG = Σ(mx)/Σm = (-0.04 + 0.03)/1.0 = -0.01 m. The centre is 10 mm to the left of the origin. This simple example omits all other components."
      },
      {
        "title": "Inspection record",
        "text": "Record drawing revision, measured arm lengths, alignment, hardware identification, sharp edges and any loose parts. Photograph discrepancies. Do not use salvaged or unidentified hardware in flight-critical joints. Actual frame release needs engineering review and testing."
      }
    ],
    "quiz": [
      {
        "question": "Why is excess frame weight undesirable?",
        "options": [
          "It increases required thrust and energy.",
          "It improves endurance automatically",
          "It removes all vibration"
        ],
        "correct": 0,
        "explanation": "It increases required thrust and energy."
      },
      {
        "question": "What is a centre of gravity?",
        "options": [
          "The tallest point",
          "The mass-weighted average position of the aircraft.",
          "The geometric centre regardless of mass"
        ],
        "correct": 1,
        "explanation": "The mass-weighted average position of the aircraft."
      },
      {
        "question": "Does a successful CAD fit establish airworthiness?",
        "options": [
          "Yes, if it looks correct",
          "Yes, if rendered in 3D",
          "No; loads, materials, joints and actual clearances must be validated."
        ],
        "correct": 2,
        "explanation": "No; loads, materials, joints and actual clearances must be validated."
      }
    ],
    "checkpoint": "Produce a dimensioned mock-up inspection record without claiming flight readiness."
  },
  {
    "id": 5,
    "title": "Motors, propellers and batteries",
    "goal": "Understand how propulsion and energy storage are selected together.",
    "theory": [
      {
        "title": "Brushless motors and propellers",
        "text": "A brushless motor uses electronic commutation. Motor KV is approximately the unloaded speed in rpm per volt, not a power rating. Propeller diameter and pitch affect load, thrust and efficiency. An ESC must support the motor's current, voltage and control protocol. Match manufacturer test data for the actual motor-propeller-battery combination."
      },
      {
        "title": "Thrust and endurance",
        "text": "At hover, thrust balances weight. The maximum thrust must also allow control and real operating margins, established using trustworthy test data. Battery capacity (Ah) is charge storage; 1 Ah = 1000 mAh. Nominal battery energy is voltage × Ah. Actual flight duration depends on current, temperature, efficiency, voltage sag and reserve."
      },
      {
        "title": "Lithium battery care",
        "text": "Use only an intact, compatible pack and approved charger with the correct chemistry and cell settings. Follow temperature and storage guidance; charge under supervision on a suitable noncombustible surface away from combustibles. Never charge a swollen, damaged or overheating pack. Isolate it safely and consult local disposal guidance."
      }
    ],
    "practical": [
      {
        "title": "Datasheet comparison",
        "text": "For two hypothetical motor candidates, record weight, voltage range, KV, compatible propellers, measured thrust/current table and ESC compatibility. Compare them against a documented all-up mass. Reject combinations without reliable data; do not buy based on KV alone."
      },
      {
        "title": "Worked example",
        "text": "A training example (not a recommended pack): nominal 12 V × 2 Ah = 24 Wh. If an ideal constant load draws 60 W, t = 24/60 = 0.4 h = 24 min before reserve and losses. This is not expected flight time. Measured current and safe reserve are required."
      },
      {
        "title": "Battery safety practice",
        "text": "Identify the pack label, charger settings, connector and physical condition using a safe demonstration battery. Do not improvise a charger or connector. Learn how to stop charging and how to move away and call for help if the battery smokes or heats unexpectedly."
      }
    ],
    "quiz": [
      {
        "question": "What does motor KV indicate?",
        "options": [
          "Maximum battery capacity",
          "Approximate unloaded rpm per volt.",
          "Maximum thrust"
        ],
        "correct": 1,
        "explanation": "Approximate unloaded rpm per volt."
      },
      {
        "question": "Convert 2200 mAh to Ah.",
        "options": [
          "22 Ah",
          "0.22 Ah",
          "2.2 Ah."
        ],
        "correct": 2,
        "explanation": "2.2 Ah."
      },
      {
        "question": "Why is calculated ideal endurance greater than usable endurance?",
        "options": [
          "Reserve, losses, changing loads, temperature and voltage sag reduce usable duration.",
          "Ideal time already includes all margins",
          "Usable time always exceeds ideal time"
        ],
        "correct": 0,
        "explanation": "Reserve, losses, changing loads, temperature and voltage sag reduce usable duration."
      }
    ],
    "checkpoint": "Prepare a compatibility matrix; do not select the real motor or battery until reviewed."
  },
  {
    "id": 6,
    "title": "Electrical assembly",
    "goal": "Plan the wiring, make a safe unpowered prototype and understand verification.",
    "theory": [
      {
        "title": "Power versus signals",
        "text": "The main power path connects the battery and rated distribution to ESC inputs. Each ESC drives its own motor. The controller receives regulated power, not arbitrary battery voltage. Signal outputs tell ESCs what to do. Receiver, GNSS and telemetry connections depend on the selected controller's exact pinout and protocol."
      },
      {
        "title": "Connection strategy",
        "text": "Use documented pinouts, rated connectors, cables and insulation. Align the wiring diagram with the actual hardware. Avoid sharp aluminium edges; provide strain relief and route wires away from rotor sweeps. High-current wiring and signal wiring need careful layout to reduce interference."
      },
      {
        "title": "Controlled commissioning",
        "text": "Keep the battery disconnected throughout assembly and remove all propellers. A qualified person should inspect polarity, insulation, wiring continuity and possible shorts, then use a suitable protected/current-limited commissioning arrangement. If current, smell, heat or behaviour is abnormal, disconnect safely and investigate before retrying."
      }
    ],
    "practical": [
      {
        "title": "Prepare a wiring plan",
        "text": "Draw six ESC/motor branches, a compatible power module, FC, radio receiver and optional GNSS. Label power and signal paths differently. Use actual manufacturer's voltage, current and connector specifications; this manual is not a pinout."
      },
      {
        "title": "Document a harness",
        "text": "Using disconnected practice wires, make labels for positive, return and signal. Record continuity end to end and inspect for unintended shorts. In a real assembled circuit some components influence meter readings; a continuity beep alone does not prove correctness."
      },
      {
        "title": "Commissioning gate",
        "text": "Ask a qualified reviewer to sign off polarity, power-module compatibility, conductor ratings, connector locking and rotor clearance. If any connector or voltage is unknown, leave the aircraft unpowered. Never install propellers during electronics checks."
      }
    ],
    "quiz": [
      {
        "question": "Why must FC supply voltage be checked?",
        "options": [
          "Any input voltage works",
          "It sets the propeller pitch",
          "Incorrect voltage can damage the controller."
        ],
        "correct": 2,
        "explanation": "Incorrect voltage can damage the controller."
      },
      {
        "question": "What is strain relief?",
        "options": [
          "Support that prevents cable movement from stressing a joint.",
          "A software calibration",
          "A battery discharge mode"
        ],
        "correct": 0,
        "explanation": "Support that prevents cable movement from stressing a joint."
      },
      {
        "question": "When may the battery be connected for commissioning?",
        "options": [
          "As soon as the frame is assembled",
          "After safe unpowered verification and qualified review using suitable protection.",
          "Before checking polarity"
        ],
        "correct": 1,
        "explanation": "After safe unpowered verification and qualified review using suitable protection."
      }
    ],
    "checkpoint": "Draw a complete model-specific wiring schematic and pass unpowered inspection."
  },
  {
    "id": 7,
    "title": "Flight controller configuration",
    "goal": "Learn firmware, calibration, modes and failsafes without spinning propellers.",
    "theory": [
      {
        "title": "Firmware and frame mapping",
        "text": "Firmware is onboard controller software. ArduPilot Copter is one possible platform, not a decision on final hardware. Choose firmware supported by the exact FC. Its frame class, orientation and motor output mapping must precisely match the physical airframe. Wrong mapping can produce violent instability. [3, 4]"
      },
      {
        "title": "Calibrations",
        "text": "A controller needs correct orientation and calibrated sensors and radio inputs. Check the ground station attitude display against actual motion. The accelerometer, compass, radio and power monitor each have specific official procedures. Calibration does not replace mechanical alignment or interference inspection."
      },
      {
        "title": "Flight modes and failsafes",
        "text": "Stabilized modes assist attitude; altitude and position modes add sensor-dependent control; return-to-launch (RTL) depends on valid position, home, sufficient energy and clear routing. A failsafe is a configured response to a fault (e.g., lost control link or low battery). Keep arming checks active; investigate warnings rather than bypassing them. [5]"
      }
    ],
    "practical": [
      {
        "title": "Virtual setup first",
        "text": "Use a supported simulator or software-in-the-loop (SITL). In a training profile, inspect frame settings, transmitter inputs and the simulated attitude display. Practice selecting a self-leveling mode and a position-assisted mode, then explain their sensor requirements."
      },
      {
        "title": "Hardware verification (instructor)",
        "text": "With the real aircraft secured on a suitable bench, all propellers removed, and approved power commissioning complete, follow the exact controller documentation to verify motor mapping and direction, channel sense and mode switch. Record the installed firmware and parameter backup."
      },
      {
        "title": "Fault drill",
        "text": "In simulation, practice low-battery and lost-link events. Observe configured behaviour, check logs and explain how a pilot can remain safe. Do not deliberately interrupt control of an aircraft in flight. A ground test of radio failsafe requires an instructor-designed, propeller-free procedure."
      }
    ],
    "quiz": [
      {
        "question": "Why is motor mapping critical?",
        "options": [
          "Wrong mapping can cause loss of control.",
          "Only cosmetic appearance changes",
          "It determines battery chemistry"
        ],
        "correct": 0,
        "explanation": "Wrong mapping can cause loss of control."
      },
      {
        "question": "Does RTL always guarantee a safe return?",
        "options": [
          "Yes, under all conditions",
          "No; position, home, battery and obstacle conditions matter.",
          "Yes, if radio is powered"
        ],
        "correct": 1,
        "explanation": "No; position, home, battery and obstacle conditions matter."
      },
      {
        "question": "What should you do if arming checks fail?",
        "options": [
          "Disable the checks",
          "Try flying to find the problem",
          "Stop, diagnose and resolve the cause; never bypass checks to fly."
        ],
        "correct": 2,
        "explanation": "Stop, diagnose and resolve the cause; never bypass checks to fly."
      }
    ],
    "checkpoint": "Explain each configured mode and failsafe and demonstrate verification in simulation."
  },
  {
    "id": 8,
    "title": "Flight simulator training",
    "goal": "Develop muscle memory and orientation before outdoor flight.",
    "theory": [
      {
        "title": "Mode 2 controls",
        "text": "A common Mode 2 transmitter uses the left vertical stick for throttle and left horizontal for yaw. The right vertical commands pitch; right horizontal commands roll. Verify the actual controller mode and channel direction. Many throttle sticks do not automatically centre."
      },
      {
        "title": "Orientation",
        "text": "Controls are relative to the aircraft's heading. With the nose away, the aircraft's right is usually your right. With the nose towards you, left/right appear reversed from your view. Learn to recognise heading visually and make small, deliberate inputs."
      },
      {
        "title": "Practice principles",
        "text": "Begin in a stable training model and clear virtual area. Avoid moving several controls aggressively at once. Fly a short pattern, land and review. Practise recovery from drift and disorientation without abrupt control inputs. Simulator skill does not establish competence on a real vehicle."
      }
    ],
    "practical": [
      {
        "title": "Drill 1: take-off and hover",
        "text": "In simulation only, establish a level hover with nose away. Maintain it for 30 s within a marked virtual 2 m radius, then land. Repeat five times. If this is difficult, reduce distractions and repeat until consistent."
      },
      {
        "title": "Drill 2: orientation and movement",
        "text": "Fly a simple square using pitch/roll with nose away. Pause at each corner. Then practice yawing 90° and 180° while hovering; repeat square with a different heading. Practice nose-in hover only after stable nose-away hover."
      },
      {
        "title": "Drill 3: simulated emergencies",
        "text": "With a training instructor or simulator tutorial, practise controlled recovery from drift, low-battery warnings and simulated lost-link response. Establish a clear landing zone, land, disarm and review the log. Record attempts, errors and improvements."
      }
    ],
    "quiz": [
      {
        "question": "Which stick typically controls yaw in Mode 2?",
        "options": [
          "Right stick vertical",
          "Left stick, horizontal.",
          "Left stick vertical"
        ],
        "correct": 1,
        "explanation": "Left stick, horizontal."
      },
      {
        "question": "Why can nose-in control feel reversed?",
        "options": [
          "Controls become GPS coordinates",
          "The transmitter automatically reverses",
          "Commands are aircraft-relative, while you see it from the opposite heading."
        ],
        "correct": 2,
        "explanation": "Commands are aircraft-relative, while you see it from the opposite heading."
      },
      {
        "question": "Does simulator success authorize real flight?",
        "options": [
          "No.",
          "Yes, immediately",
          "Yes, if a screenshot exists"
        ],
        "correct": 0,
        "explanation": "No."
      }
    ],
    "checkpoint": "Repeat five stable virtual take-offs and landings and complete a basic orientation drill."
  },
  {
    "id": 9,
    "title": "Ground testing and release",
    "goal": "Learn to recognise no-go conditions and record evidence before flight.",
    "theory": [
      {
        "title": "Mechanical checks",
        "text": "Confirm assembly against the approved drawing and inspect motors, mounts, fasteners, landing gear, battery retention and wiring. Check clearance across all rotor sweep envelopes with the aircraft unpowered. Reject cracks, deformation, worn connectors, loose mountings or any uncertain fastener."
      },
      {
        "title": "Electrical and software checks",
        "text": "Check the recorded firmware, sensor health, correct direction/mapping and transmitter channel direction. Rotor mapping checks are propeller-free. Validate measured battery readings and failsafe behaviour using safe ground/simulation methods. Never defeat pre-arm checks to proceed. [6]"
      },
      {
        "title": "Release decision",
        "text": "A new custom aircraft requires independent engineering assessment, appropriate test planning, risk controls and an experienced test pilot. An unverified aluminium frame, motor/battery system or simulation is not flight-ready. Propeller installation and initial powered rotor testing are restricted to an approved procedure by competent personnel."
      }
    ],
    "practical": [
      {
        "title": "Inspection exercise",
        "text": "Print the checklist near the back of this manual and complete it for an unpowered mock-up. Use Pass, Fail or Not assessed, with evidence. Unknown is a no-go. A second reviewer should inspect each safety-critical item."
      },
      {
        "title": "Investigate a fault",
        "text": "Scenario: ground-station attitude tilts while the level aircraft remains stationary. Record evidence, stop commissioning and consult the controller's orientation and calibration guidance. Do not attempt a take-off to see whether it fixes itself."
      },
      {
        "title": "Readiness report",
        "text": "List outstanding unknowns: structural review, component ratings, software setup, approved operating site, pilot competence, battery condition and emergency arrangements. Define the resolution and responsible person for each. Keep status NO-GO until all have documented acceptance."
      }
    ],
    "quiz": [
      {
        "question": "What does an unknown inspection item mean?",
        "options": [
          "Assume pass",
          "Release for a short test",
          "No-go until resolved."
        ],
        "correct": 2,
        "explanation": "No-go until resolved."
      },
      {
        "question": "Should propellers be installed during motor mapping checks?",
        "options": [
          "No.",
          "Yes, for visual confirmation",
          "Only half of them"
        ],
        "correct": 0,
        "explanation": "No."
      },
      {
        "question": "Can successful simulation certify the physical airframe?",
        "options": [
          "Yes, automatically",
          "No; real hardware requires independent inspection and verification.",
          "Only if it looks realistic"
        ],
        "correct": 1,
        "explanation": "No; real hardware requires independent inspection and verification."
      }
    ],
    "checkpoint": "Complete a scoped ground-check record, with all unresolved items explicitly marked no-go."
  },
  {
    "id": 10,
    "title": "Supervised practical piloting",
    "goal": "Transfer simulator skills to an approved small training drone.",
    "theory": [
      {
        "title": "Training aircraft",
        "text": "Begin hands-on training with a proven, lightweight training drone in an authorized setting with an experienced instructor who can intervene. Do not use the custom hexacopter for your first flight. Verify manufacturer instructions, site conditions and local authorization before any flight."
      },
      {
        "title": "Flight sequence",
        "text": "Brief the objectives and emergency options. Inspect aircraft and site, clear people and animals, verify controller and battery, and have the instructor confirm conditions. The instructor directs arming and take-off. Practise a low, stable hover, then gentle directional movement and a controlled landing. Disarm after touchdown before approach."
      },
      {
        "title": "Situational awareness",
        "text": "Keep the aircraft in visual line of sight; avoid people, traffic, buildings, power lines and other aircraft. Fly only in conditions within aircraft and pilot limits. Stop if orientation, wind, control or battery status becomes uncertain. Never try to catch an armed drone or enter the rotor area."
      }
    ],
    "practical": [
      {
        "title": "Session A: instructor demonstration",
        "text": "Observe pre-flight briefing, control checks, take-off, hover and landing. Explain each step back to the instructor. Do not arm or fly without permission."
      },
      {
        "title": "Session B: supervised control",
        "text": "On an approved trainer, practise small pitch/roll commands with pauses and nose-away orientation. Progress to turns, square patterns and landing only when the instructor judges you ready. If control becomes uncertain, follow the agreed handover procedure."
      },
      {
        "title": "Session C: debrief",
        "text": "Record aircraft ID, site, weather, authorization, instructor, flight duration, skills, errors and safety observations. Compare performance to simulator drills. Repeat the lesson rather than progressing if the instructor identifies a gap."
      }
    ],
    "quiz": [
      {
        "question": "What aircraft should you learn on first?",
        "options": [
          "An approved small trainer, with an instructor.",
          "The untested custom hexacopter",
          "A large payload drone alone"
        ],
        "correct": 0,
        "explanation": "An approved small trainer, with an instructor."
      },
      {
        "question": "When may you approach the landed aircraft?",
        "options": [
          "During descent",
          "After it is confirmed disarmed and safe.",
          "As the rotors slow, while still armed"
        ],
        "correct": 1,
        "explanation": "After it is confirmed disarmed and safe."
      },
      {
        "question": "What should you do if you lose orientation?",
        "options": [
          "Increase throttle sharply",
          "Ignore the issue and continue",
          "Follow the agreed instructor handover/recovery procedure."
        ],
        "correct": 2,
        "explanation": "Follow the agreed instructor handover/recovery procedure."
      }
    ],
    "checkpoint": "Instructor confirms safe training-drone handling; custom-aircraft testing remains separate."
  },
  {
    "id": 11,
    "title": "Navigation and responsible operations",
    "goal": "Plan legal, conservative flights and understand limits of assisted navigation.",
    "theory": [
      {
        "title": "Position and maps",
        "text": "GNSS estimates position using satellite signals; a compass assists heading and the barometer assists height estimates. Signals can be degraded by surroundings or interference. A map may omit obstacles. Telemetry reports states but is not a substitute for direct visual awareness."
      },
      {
        "title": "Flight planning",
        "text": "Before any flight, define purpose, site boundary, permitted height, weather limits, energy reserve, landing zones, obstacles, emergency plan and people exclusion. Automatic navigation is an advanced skill: first verify manual handling, position hold and return behaviour under the instructor's approved plan."
      },
      {
        "title": "Malawi authorization",
        "text": "The Civil Aviation Act 2017, section 43, sets a framework for registration, licences and authorizations. Contact the Malawi Civil Aviation Authority (MCAA) before outdoor operation to confirm aircraft registration, remote pilot requirements, site/airspace permissions and current rules for your intended activity. Do not assume generic limits from another country apply in Malawi. [1, 2]"
      }
    ],
    "practical": [
      {
        "title": "Paper mission plan",
        "text": "Draw an illustrative training area with launch and alternate landing points, boundaries and hazards. Mark a clear observer position and safe separation from people. This is a planning exercise, not authorization to fly."
      },
      {
        "title": "Weather and energy decision",
        "text": "Scenario: wind increases, battery state declines faster than expected and people enter the planned area. Stop or cancel the training exercise; follow the instructor's emergency plan. Do not stretch energy reserve to finish a mission."
      },
      {
        "title": "Compliance exercise",
        "text": "Prepare questions for MCAA: What aircraft registration, training, licence, authorization, insurance or location requirements apply? What conditions are permitted for a custom aircraft? Save the official response in your records. See references for contact and regulations."
      }
    ],
    "quiz": [
      {
        "question": "Can GPS replace visual line of sight?",
        "options": [
          "Yes, always",
          "No.",
          "Yes, at low altitude"
        ],
        "correct": 1,
        "explanation": "No."
      },
      {
        "question": "Why plan an alternate landing location?",
        "options": [
          "To extend the mission indefinitely",
          "To avoid checking weather",
          "To provide a suitable option if the original landing zone becomes unsafe."
        ],
        "correct": 2,
        "explanation": "To provide a suitable option if the original landing zone becomes unsafe."
      },
      {
        "question": "Who confirms Malawi aviation requirements?",
        "options": [
          "Malawi Civil Aviation Authority.",
          "Any online simulator",
          "A foreign aviation authority"
        ],
        "correct": 0,
        "explanation": "Malawi Civil Aviation Authority."
      }
    ],
    "checkpoint": "Prepare a paper plan and obtain applicable authorization before any real operation."
  },
  {
    "id": 12,
    "title": "Maintenance and troubleshooting",
    "goal": "Maintain a service history and diagnose problems safely.",
    "theory": [
      {
        "title": "Routine maintenance",
        "text": "After each session, disarm and isolate power as instructed. Inspect propellers for damage, frame and joints for looseness, motors for abnormal play, cable insulation and battery condition. Replace damaged flight-critical parts with verified compatible components. Record repairs, firmware changes and inspections."
      },
      {
        "title": "Troubleshooting logic",
        "text": "Start with symptoms and evidence, not guesses. Check the manual, configuration, logs and connectors with the vehicle safe. Separate mechanical, electrical and software causes. Change one controlled item at a time and document the result. Unexplained vibration, heat or loss of control is a no-go."
      },
      {
        "title": "Records and continued learning",
        "text": "Log date, aircraft revision, battery identifier, flight time, faults, maintenance action and reviewer. Reinspect and repeat relevant ground checks after a change. Maintain separate records for simulation and real flight. A successful repair does not automatically restore airworthiness."
      }
    ],
    "practical": [
      {
        "title": "Case A: no communication",
        "text": "In an unpowered training mock-up or simulator, trace the control path. Verify compatible equipment, cables and configuration against documentation. On real equipment, a reviewer must approve safe powered diagnosis. Never substitute an unknown voltage or connector."
      },
      {
        "title": "Case B: vibration warning",
        "text": "Stop the session safely and quarantine the aircraft. Once disarmed and isolated, inspect for loose joints, damaged propellers, motor play and cable contact. Review flight logs with an experienced technician. Do not compensate blindly with software tuning."
      },
      {
        "title": "Create your project log",
        "text": "Make a dated record of all simulated hours, practical trainer sessions, assembly revisions, measurements and defects. Set review dates for unresolved items. If you reuse salvaged parts in mock-ups, record provenance and clearly label them NOT FOR FLIGHT."
      }
    ],
    "quiz": [
      {
        "question": "What should happen after a component replacement?",
        "options": [
          "Nothing if it fits",
          "Immediately resume flight",
          "Repeat relevant inspections and verification."
        ],
        "correct": 2,
        "explanation": "Repeat relevant inspections and verification."
      },
      {
        "question": "What should you do with unexplained vibration?",
        "options": [
          "Stop, isolate, investigate and obtain review before further flight.",
          "Increase gain blindly",
          "Continue until it fails"
        ],
        "correct": 0,
        "explanation": "Stop, isolate, investigate and obtain review before further flight."
      },
      {
        "question": "Why keep simulation and real flight records separate?",
        "options": [
          "They are equivalent",
          "Simulation evidence is not evidence of real-world airworthiness or flight time.",
          "Real flight time is not relevant"
        ],
        "correct": 1,
        "explanation": "Simulation evidence is not evidence of real-world airworthiness or flight time."
      }
    ],
    "checkpoint": "Submit a complete maintenance record and final competency review."
  }
];
